// The General statistics page: what the players use, from files/server_stats.json (written by the
// server's ban_stats.py once a day). By players, a player counts once for each client (engine, OS,
// renderer) they used in the period shown, so one who used two counts for both, and the percentages
// are of all the players, which can add up to more than 100%. By hours, each slice is the time played
// with it. Countries are where the players' IP addresses were when they joined.

var g_server_stats = null;
var g_show_all = {}; // chart key -> whether its full list is open
var g_update_time = 0;
var g_scope = "recent"; // "all", a year ("2025"), or "recent"
var g_measure = "hours"; // "players" or "hours"

const PIE_CHARTS = [
	{ key: "client", title: "Client" },
	{ key: "renderer", title: "Renderer" },
	{ key: "os", title: "Operating system" },
	{ key: "engine", title: "Engine" },
	// cultural realms; the ones under 1% share one slice ("Other")
	{ key: "realm", title: "Region", minShare: 0.01 },
	// the biggest few get a slice each, and the rest share one ("Other"), listed under "Show all"
	{ key: "language", title: "Language", top: 7,
		tip: "The language each player picked last for the chat translator (since December 2024). Players who never picked one aren't counted." },
	{ key: "country", title: "Country", top: 7 },
];
const PIE_OTHER = "Other";
const PIE_OTHER_COLOR = "#9a9a9a";

// Each value keeps its color whichever players are shown, so the colors follow the value, not its rank.
// Values not listed take the next free color, and "Unknown" is always grey.
// The colors of values that have their own: the clients and engines their icons', the countries their
// flags' (in different shades where flags alike are shown together) and the regions ones that tell the
// big ones apart. The rest take PIE_COLORS that their chart doesn't use, in order of size.
const VALUE_COLORS = {
	client: { "Half-Life": "#e76624", "SevenKewp": "#22c3e6", "BugfixedHL": "#c81e32", "Adrenaline Gamer": "#b2d43c" },
	renderer: { "OpenGL": "#338ced", "Software": "#e76624" },
	os: { "Windows": "#338ced", "Linux": "#e76624" },
	engine: { "Steam": "#338ced", "Steam legacy": "#a3b83e", "Xash3D": "#e5413a" },
	realm: {
		"Latin American": "#338ced", "Anglo-American": "#e76624", "Eastern European": "#00a888",
		"Islamic": "#e3b20e", "Western European": "#84b9f3", "East Asian": "#e24d8b",
		"Southeast Asian": "#2f7d1f", "Australasian": "#6fd8bf", "South Asian": "#b9a9f6",
		"Sub-Saharan African": "#a8336a", "Pacific": "#9887ef",
	},
	country: {
		US: "#338ced", PE: "#eb6263", TR: "#b01e28", RU: "#6a4ce2", AR: "#84b9f3", BR: "#0aac23",
		CA: "#e8e8e8", UA: "#f3c75f", GB: "#1c4aa0", VE: "#d28e05", AU: "#7fd98c", RO: "#9a6b00",
	},
};
// Past the 8 colors, slices take lighter shades of the first 7 and then darker shades of all 8, in an
// order that keeps neighboring slices apart for color-blind viewers too. The legend's names and the
// hover highlight tell them apart.
const PIE_COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263",
	"#6fd8bf", "#f6a57c", "#84b9f3", "#f3c75f", "#f08fb8", "#7fd98c", "#b9a9f6",
	"#0a7a62", "#b5541c", "#1b64be", "#9a6b00", "#a8336a", "#2f7d1f", "#6a4ce2", "#b83a3b"];
const PIE_LEGEND_ROWS = 12; // a longer legend goes in more columns, beside the pie
const PIE_UNKNOWN_COLOR = "#6a6a6a";

const PIE_VALUE_TIPS = {
	"Steam": "The current Half-Life release on Steam (the 25th anniversary update)",
	"Steam legacy": "Half-Life's steam_legacy beta branch, from before the 25th anniversary update",
	"Xash3D": "Xash3D FWGS, an open-source engine that runs Half-Life",
	"Unknown": "Players who joined before the server logged this, or whose game didn't answer the server's queries",
};

// tips for one chart's values, in place of PIE_VALUE_TIPS
const CHART_VALUE_TIPS = {
	// the server has logged languages since players could pick them, so no log means no pick
	language: { "Unknown": "The player never selected a language" },
};

var g_value_colors = {}; // chart key -> value -> color
var g_max_legend_rows = {}; // chart key -> the most legend rows it has in any view, for its height

// Gives each chart's values their colors once, so a value keeps its color in every view and period.
// Values without a color in VALUE_COLORS that get a slice anywhere take the free colors in order of how
// many players they had all time.
function assign_value_colors() {
	let clients = g_server_stats.clients;
	let scopes = clients.scopes || ["all", "recent"];
	for (const chart of PIE_CHARTS) {
		let shown = new Set();
		for (const measure of ["players", "hours"]) {
			for (const scope of scopes) {
				let counts = get_chart_counts(chart, measure, scope);
				let entries = get_pie_entries(chart, counts).entries;
				g_max_legend_rows[chart.key] = Math.max(g_max_legend_rows[chart.key] || 1, entries.length);
				for (const [value] of entries) {
					shown.add(value);
				}
			}
		}
		let allPlayers = (clients.players.all || {})[chart.key] || {};
		let allHours = (clients.hours.all || {})[chart.key] || {};
		let fixed = VALUE_COLORS[chart.key] || {};
		let rank = (v) => -((allPlayers[v] || 0) * 1e6 + (allHours[v] || 0));
		let order = [...shown].filter(v => v != "Unknown" && v != PIE_OTHER && !fixed[v]).sort((a, b) => rank(a) - rank(b));

		let colors = { ...fixed, "Unknown": PIE_UNKNOWN_COLOR };
		colors[PIE_OTHER] = PIE_OTHER_COLOR;
		let used = new Set(Object.values(fixed));
		let free = PIE_COLORS.filter(c => !used.has(c));
		order.forEach((value, i) => colors[value] = i < free.length ? free[i] : PIE_UNKNOWN_COLOR);
		g_value_colors[chart.key] = colors;
	}
}

// The players or hours of a chart in one view. The countries come from every join, but the client
// details start in November 2024 and the languages in December 2024, so those charts count the rest
// as "Unknown", and every chart adds up to the same total.
function get_chart_counts(chart, measure, scope) {
	let clients = g_server_stats.clients;
	let stats = (clients[measure] || {})[scope] || {};
	let counts = { ...(stats[chart.key] || {}) };
	if (chart.key == "country" || chart.key == "realm") {
		return counts;
	}
	let missing = 0;
	if (measure == "players") {
		let totals = chart.key == "language" ? clients.language_player_totals : clients.player_totals;
		if (totals && clients.country_player_totals) {
			missing = clients.country_player_totals[scope] - totals[scope];
		}
	} else {
		let sum = (c) => Object.values(c || {}).reduce((a, n) => a + n, 0);
		missing = sum(stats.country) - sum(stats[chart.key]);
	}
	// rounding the hours leaves crumbs
	if (missing > (measure == "players" ? 0 : 0.5)) {
		counts["Unknown"] = (counts["Unknown"] || 0) + missing;
	}
	return counts;
}

function get_value_colors(key) {
	return g_value_colors[key] || {};
}

// The slices of a chart: entries are [value, count], biggest first, with the values that share the
// "Other" slice (folded) past the biggest few (chart.top) or too small to see (chart.minShare).
function get_pie_entries(chart, counts) {
	let allEntries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
	let entries = allEntries;
	let total = allEntries.reduce((sum, e) => sum + e[1], 0);

	let folded = [];
	let known = allEntries.filter(e => e[0] != "Unknown");
	if (chart.top && known.length > chart.top + 1) {
		folded = known.slice(chart.top);
	} else if (chart.minShare) {
		let small = allEntries.filter(e => e[0] != "Unknown" && e[1] < total * chart.minShare);
		if (small.length > 1) {
			folded = small;
		}
	}
	let otherCount = folded.reduce((sum, e) => sum + e[1], 0);
	if (folded.length) {
		entries = allEntries.filter(e => !folded.includes(e));
		entries.push([PIE_OTHER, otherCount]);
	}
	return { allEntries, entries, folded, otherCount, total };
}

// shorter names for the countries whose names are long
const COUNTRY_SHORT_NAMES = { US: "USA", GB: "UK", NL: "Netherlands" };

var g_language_names = null;

// the translator's names, where the browser's would differ
const LANGUAGE_NAMES = { "zh-cn": "Chinese (Simplified)", "zh-tw": "Chinese (Traditional)" };

// "es" -> "Spanish", in English like the rest of the page
function get_language_name(code) {
	if (LANGUAGE_NAMES[code]) {
		return LANGUAGE_NAMES[code];
	}
	try {
		if (!g_language_names) {
			g_language_names = new Intl.DisplayNames(["en"], { type: "language" });
		}
		let name = g_language_names.of(code);
		return name && name != code ? name : code;
	} catch (e) {
		return code;
	}
}

function get_value_name(key, value) {
	if (key == "language" && value == "Unknown") {
		return "Not selected";
	}
	if (key == "language" && value != "Unknown" && value != PIE_OTHER) {
		return get_language_name(value);
	}
	if (key == "country" && value != "Unknown" && value != PIE_OTHER) {
		let names = g_server_stats.clients.country_names || {};
		return COUNTRY_SHORT_NAMES[value] || names[value] || value;
	}
	return value;
}

function add_value_name(cell, key, value) {
	let span = document.createElement("span");
	span.className = "value_name";
	if (key == "country" && value != "Unknown" && value != PIE_OTHER) {
		let flag = document.createElement("img");
		flag.className = "pie_flag";
		flag.src = "flags/" + value.toLowerCase() + ".svg";
		flag.alt = "";
		span.appendChild(flag);
	}
	span.appendChild(document.createTextNode(get_value_name(key, value)));
	cell.appendChild(span);
}

function format_amount(count) {
	if (g_measure == "hours") {
		return count < 10 ? count.toFixed(1) : Math.round(count).toLocaleString();
	}
	return count.toLocaleString();
}

function describe_amount(count) {
	if (g_measure == "hours") {
		let hours = count < 10 ? count.toFixed(1) : Math.round(count).toLocaleString();
		return hours + " hour" + (hours == "1.0" ? "" : "s");
	}
	return count.toLocaleString() + " player" + (count == 1 ? "" : "s");
}

function format_percent(count, total) {
	let pct = total ? count * 100 / total : 0;
	if (pct > 0 && pct < 0.1) {
		return "<0.1%";
	}
	return (pct >= 10 || pct == 0 ? pct.toFixed(0) : pct.toFixed(1)) + "%";
}

const SVG_NS = "http://www.w3.org/2000/svg";

// a pie slice from angle a0 to a1 (radians, clockwise from 12 o'clock)
function pie_slice_path(cx, cy, r, a0, a1) {
	if (a1 - a0 >= Math.PI * 2 - 0.0001) {
		// a whole circle can't be one arc
		return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r} Z`;
	}
	let x0 = cx + r * Math.sin(a0), y0 = cy - r * Math.cos(a0);
	let x1 = cx + r * Math.sin(a1), y1 = cy - r * Math.cos(a1);
	let large = a1 - a0 > Math.PI ? 1 : 0;
	return `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} Z`;
}

function show_tooltip(event, text) {
	let tip = document.getElementById("pie_tooltip");
	tip.textContent = text;
	tip.classList.remove("hidden");
	let x = event.clientX + 14, y = event.clientY + 14;
	let rect = tip.getBoundingClientRect();
	if (x + rect.width > window.innerWidth - 4) {
		x = event.clientX - rect.width - 14;
	}
	if (y + rect.height > window.innerHeight - 4) {
		y = event.clientY - rect.height - 14;
	}
	tip.style.left = x + "px";
	tip.style.top = y + "px";
}

function hide_tooltip() {
	document.getElementById("pie_tooltip").classList.add("hidden");
}

// players: how many players there were in the period, for the percentages (the counts can add up to
// more). Without it, percentages are of the counts' total.
// the names of a region's countries in the period shown, biggest first
function get_realm_countries(realm) {
	let clients = g_server_stats.clients;
	let realms = clients.country_realms || {};
	let countries = (clients[g_measure][g_scope] || {}).country || {};
	return Object.entries(countries)
		.filter(([code, count]) => realms[code] == realm)
		.sort((a, b) => b[1] - a[1])
		.map(([code, count]) => get_value_name("country", code))
		.join(", ");
}

// extras: cards to add after the charts (the full list of a chart's values)
function draw_pie_chart(chart, counts, players, extras) {
	let card = document.createElement("div");
	card.className = "pie_card";

	let title = document.createElement("div");
	title.className = "pie_title";
	title.textContent = chart.title;
	if (chart.tip) {
		title.title = chart.tip;
		title.classList.add("has_tip");
	}
	card.appendChild(title);

	let body = document.createElement("div");
	body.className = "pie_body";
	card.appendChild(body);

	let { allEntries, entries, folded, otherCount, total } = get_pie_entries(chart, counts);
	let pctTotal = players || total;
	let colors = get_value_colors(chart.key);
	const unit = chart.key == "country" ? " countries" : chart.key == "language" ? " languages" : "";

	const size = 160, r = size / 2 - 2;
	let svg = document.createElementNS(SVG_NS, "svg");
	svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
	svg.setAttribute("class", "pie");
	svg.setAttribute("role", "img");
	svg.setAttribute("aria-label", chart.title + ": " + entries.map(e => get_value_name(chart.key, e[0]) + " " + format_percent(e[1], total)).join(", "));
	body.appendChild(svg);

	let legendBox = document.createElement("div");
	legendBox.className = "pie_legends";
	body.appendChild(legendBox);
	let legendColumns = [];
	for (let i = 0; i < Math.max(1, Math.ceil(entries.length / PIE_LEGEND_ROWS)); i++) {
		let table = document.createElement("table");
		table.className = "pie_legend";
		legendBox.appendChild(table);
		legendColumns.push(table);
	}
	let legend = legendColumns[0];

	let rows = [];
	let slices = [];
	let angle = 0;

	function highlight(idx) {
		slices.forEach((s, i) => s && s.classList.toggle("dim", idx >= 0 && i != idx));
		rows.forEach((row, i) => row.classList.toggle("active", i == idx));
	}

	function get_tip(value, count) {
		let name = get_value_name(chart.key, value);
		if (value == PIE_OTHER) {
			name = unit ? `${folded.length} other${unit}` : folded.map(e => e[0]).join(", ");
		}
		// players come from countries rather than using them
		let usedBy = chart.key == "country" || chart.key == "realm" ? "" : "used by ";
		let tip = players ? `${name}: ${usedBy}${describe_amount(count)} (${format_percent(count, pctTotal)} of players)`
			: `${name}: ${describe_amount(count)} (${format_percent(count, pctTotal)})`;
		if (value == PIE_OTHER && players) {
			tip += "\nA player who joined from more than one of them counts for each";
		}
		if (chart.key == "realm" && value == PIE_OTHER) {
			for (const [realm, realmCount] of folded) {
				tip += "\n\n" + realm + ": " + get_realm_countries(realm);
			}
		} else if (chart.key == "realm" && value != "Unknown") {
			tip += "\n\n" + get_realm_countries(value);
		}
		return tip;
	}

	entries.forEach(([value, count], idx) => {
		let tip = get_tip(value, count);
		let valueTip = (CHART_VALUE_TIPS[chart.key] || {})[value] || PIE_VALUE_TIPS[value];
		if (valueTip) {
			tip += "\n" + valueTip;
		}

		let sweep = total ? count / total * Math.PI * 2 : 0;
		let slice = null;
		if (sweep > 0) {
			slice = document.createElementNS(SVG_NS, "path");
			slice.setAttribute("d", pie_slice_path(size / 2, size / 2, r, angle, angle + sweep));
			slice.setAttribute("fill", colors[value]);
			slice.setAttribute("class", "pie_slice");
			slice.addEventListener("mousemove", (e) => { highlight(idx); show_tooltip(e, tip); });
			slice.addEventListener("mouseleave", () => { highlight(-1); hide_tooltip(); });
			svg.appendChild(slice);
		}
		slices.push(slice);
		angle += sweep;

		let row = legendColumns[Math.floor(idx / PIE_LEGEND_ROWS)].insertRow();
		let swatchCell = row.insertCell();
		let swatch = document.createElement("span");
		swatch.className = "pie_swatch";
		swatch.style.background = colors[value];
		swatchCell.appendChild(swatch);
		let nameCell = row.insertCell();
		nameCell.className = "pie_name";
		add_value_name(nameCell, chart.key, value);
		let countCell = row.insertCell();
		countCell.className = "pie_count";
		countCell.textContent = format_amount(count);
		let pctCell = row.insertCell();
		pctCell.className = "pie_pct";
		pctCell.textContent = format_percent(count, pctTotal);
		row.title = tip;
		row.addEventListener("mouseenter", () => highlight(idx));
		row.addEventListener("mouseleave", () => highlight(-1));
		rows.push(row);
	});

	if (!entries.length) {
		let row = legend.insertRow();
		row.insertCell().textContent = g_measure == "hours" ? "No time played" : "No players";
	}

	// keeps the space for the full list's button when there's no list, so the charts don't move
	if (chart.top && !otherCount) {
		let toggle = document.createElement("button");
		toggle.className = "show_all_button";
		toggle.textContent = "Show all";
		toggle.style.visibility = "hidden";
		card.appendChild(toggle);
	}

	if (otherCount && chart.top) {
		// every value, for the ones folded into "Other", in a card the width of the page
		let toggle = document.createElement("button");
		toggle.className = "show_all_button";
		let listCard = document.createElement("div");
		listCard.className = "pie_card wide";
		let listTitle = document.createElement("div");
		listTitle.className = "pie_title";
		listTitle.textContent = "All " + (unit ? unit.trim() : chart.title.toLowerCase());
		listCard.appendChild(listTitle);
		let list = document.createElement("table");
		list.className = "pie_all";
		listCard.appendChild(list);
		allEntries.forEach(([value, count], idx) => {
			let row = list.insertRow();
			row.insertCell().textContent = (idx + 1) + ".";
			add_value_name(row.insertCell(), chart.key, value);
			let countCell = row.insertCell();
			countCell.className = "pie_count";
			countCell.textContent = format_amount(count);
			let pctCell = row.insertCell();
			pctCell.className = "pie_pct";
			pctCell.textContent = format_percent(count, pctTotal);
			row.title = get_tip(value, count);
		});
		function update() {
			toggle.textContent = g_show_all[chart.key] ? "Hide the full list" : `Show all ${allEntries.length}${unit}`;
			listCard.classList.toggle("hidden", !g_show_all[chart.key]);
		}
		toggle.addEventListener("click", () => {
			g_show_all[chart.key] = !g_show_all[chart.key];
			update();
		});
		update();
		card.appendChild(toggle);
		extras.push(listCard);
	}

	return card;
}

function draw_charts() {
	// The charts are rebuilt, and measuring them meanwhile lays out the page without them, which
	// scrolls it up. Keep where the page was scrolled to.
	let scrollX = window.scrollX, scrollY = window.scrollY;
	let container = document.getElementById("pie_charts");
	container.textContent = "";

	if (!g_server_stats) {
		container.textContent = "Failed to load the statistics.";
		return;
	}

	let stats = g_server_stats.clients[g_measure][g_scope] || {};
	let clients = g_server_stats.clients;
	let players = g_measure == "players" && clients.player_totals ? clients.player_totals[g_scope] : 0;
	// every chart counts the players it has no details for as "Unknown", so they all add up to this
	let countryPlayers = g_measure == "players" && clients.country_player_totals ? clients.country_player_totals[g_scope] : 0;
	let extras = [];
	for (const chart of PIE_CHARTS) {
		let card = draw_pie_chart(chart, get_chart_counts(chart, g_measure, g_scope), countryPlayers || players, extras);
		container.appendChild(card);

		// legends as tall as their longest in any view, so changing views doesn't move the charts
		let row = card.querySelector(".pie_legend tr");
		let legendBox = card.querySelector(".pie_legends");
		if (row && legendBox) {
			legendBox.style.minHeight = (g_max_legend_rows[chart.key] || 1) * row.offsetHeight + "px";
		}
	}
	for (const extra of extras) {
		container.appendChild(extra);
	}

	// the countries' and regions' license asks for this
	let credit = document.createElement("div");
	credit.className = "pie_credit";
	credit.innerHTML = 'IP address data powered by <a href="https://ipinfo.io" target="_blank">IPinfo</a>';
	container.appendChild(credit);

	let total = countryPlayers || players || Object.values(stats.country || stats.client || {}).reduce((sum, n) => sum + n, 0);
	document.getElementById("player_total").textContent = describe_amount(total);

	for (const button of document.querySelectorAll(".scope_button")) {
		button.classList.toggle("selected", button.dataset.scope == g_scope);
	}
	for (const button of document.querySelectorAll(".measure_button")) {
		button.classList.toggle("selected", button.dataset.measure == g_measure);
	}

	window.scrollTo(scrollX, scrollY);
}

// a button for each period the stats cover: all time, each year, and the last few days
function add_scope_buttons() {
	let bar = document.getElementById("scope_buttons");
	bar.textContent = "";
	let clients = g_server_stats ? g_server_stats.clients : null;
	let scopes = clients && clients.scopes ? clients.scopes : ["all", "recent"];
	let days = clients ? clients.recent_days : 14;

	for (const scope of scopes) {
		let button = document.createElement("button");
		button.className = "scope_button";
		button.dataset.scope = scope;
		if (scope == "all") {
			button.textContent = "All time";
		} else if (scope == "recent") {
			let period = days % 7 == 0 ? [days / 7, "week"] : [days, "day"];
			button.textContent = "Last " + (period[0] == 1 ? period[1] : period[0] + " " + period[1] + "s");
			button.title = "The last " + days + " days";
		} else {
			button.textContent = scope;
		}
		button.addEventListener("click", () => {
			g_scope = scope;
			draw_charts();
		});
		bar.appendChild(button);
	}
}

function refresh_update_time() {
	if (!g_update_time) {
		return;
	}
	let timeText = new Date(g_update_time*1000).toLocaleString(undefined, {
		year: 'numeric',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
	});

	let today = Math.floor(Date.now() / 1000);
	let timeSince = today - g_update_time;
	document.getElementById('update_time').textContent = format_age(timeSince, true, true, 2) + " ago";
	document.getElementById('update_time').title = timeText;
}

// keeps room under the page for the toolbar fixed to the bottom, which is taller where it wraps (under
// the footer, because the body is the window's height and the page overflows it)
function fit_toolbar() {
	let bar = document.querySelector(".scope_bar");
	let footer = document.querySelector(".footer");
	let update = () => footer.style.paddingBottom = (bar.offsetHeight + 10) + "px"; // and the footer's own 10px
	new ResizeObserver(update).observe(bar);
	update();
}

// the server's name, for the tab's title and the page's heading, like the other stats pages
async function load_server_name() {
	let name = "Half-Life Co-op";
	try {
		const res = await fetch(g_server_config.fastdl_url + "files/playerdb_misc.txt?t=" + Date.now());
		for (const line of (await res.text()).split(/\r?\n/)) {
			const parts = line.split("=");
			if (parts[0] == "server_name" && parts[1]) {
				name = parts[1];
				document.getElementById('server_name').textContent = name;
			}
		}
	} catch (error) {
		console.error('Failed to load the server name:', error);
	}
	document.getElementById('tab_title').textContent = "General stats - " + name;
}

async function setup() {
	init_common();
	fit_toolbar();
	document.getElementById('tab_title').textContent = "General stats - Half-Life Co-op";
	load_server_name();

	try {
		const res = await fetch(g_server_config.fastdl_url + "files/server_stats.json?t=" + Date.now());
		g_server_stats = await res.json();
		g_update_time = g_server_stats.time;
	} catch (error) {
		console.error('Failed to load JSON:', error);
	}

	if (g_server_stats) {
		assign_value_colors();
	}
	add_scope_buttons();

	for (const button of document.querySelectorAll(".measure_button")) {
		button.addEventListener("click", () => {
			g_measure = button.dataset.measure;
			draw_charts();
		});
	}

	draw_charts();
	refresh_update_time();
	setInterval(refresh_update_time, 1000);
}

function ready(fn) {
	if (document.readyState !== 'loading') {
		fn();
		return;
	}
	document.addEventListener('DOMContentLoaded', fn);
}

ready(setup);
