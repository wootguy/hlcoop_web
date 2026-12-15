// Pings: a sound, a red dot on the tab's icon and a highlighted chat message when something the user
// asked to hear about happens. Configured in the Pings dialog (the chat settings cog), saved in
// g_settings.pings.

// files in sound/, without .wav, in the order the Sound list shows them
const PING_SOUNDS = [
	"bell1",
	"bell2",
	"blip1",
	"blip2",
	"button3",
	"menu1",
	"menu2",
	"use",
	"use2",
	"vox_attention",
	"vox_buzwarn",
	"vox_dadeda",
	"vox_deeoo",
	"vox_doop",
	"vox_woop",
];

const PING_PLAYERS_COOLDOWN = 5*60*1000; // between pings for the player count going over the limit
const PING_KINDS = ["chat", "map", "server", "report"]; // each has its own sound
const PING_ADMIN_ID = 76561197970806204n; // the only one sent reports, so the only one who sees their setting
const PING_HISTORY_MAX = 100; // pings kept in the history
const PING_SOUND_COOLDOWN = 1000; // so a burst of pings plays one sound
const PING_NEXT_MAP_FRACTION = 0.5; // of the current map's median time, before pinging for the next map
const PING_NEXT_MAP_SERIES_DELAY = 2*60; // seconds into a series' last map, which has no median time of its own
const PING_NO_SOUND = "none"; // the Sound choice for pinging silently
const WEBMSG_CHAT_TYPE_PING = 258; // a message added by a ping that wasn't for a chat message

var g_ping_history = []; // {id, time, text, map, read}, oldest first
var g_ping_messages = new Map(); // ping id -> its chat message, for pings on this page

var g_ping_state = {
	live: false, // chat history has been received, so new chat messages are live
	map: undefined, // the current map, once map info has been received on this server
	player_count: -1, // players in the server, once a player list has been received
	last_players_ping: 0,
	early_pinged: new Set(), // next maps that pinged during the current map
	outage: false, // the connection was lost, and nothing has been received since
	lost_time: 0, // when the connection was last lost (epoch ms), for crash messages in chat history
	crash_pinged: "", // the time and text of the last crash message pinged for
	last_sound: 0,
	badge: false,
	icon_href: "", // the tab icon without a badge
	badge_href: "", // the tab icon with a badge, once drawn
};

function get_ping_settings() {
	let defaults = {
		sound_chat: "blip2",
		sound_map: "vox_doop",
		sound_server: "bell2",
		sound_report: "vox_buzwarn",
		in_game: false,
		words: "",
		unplayed_load: false,
		fav_load: false,
		map_names: "",
		early: false,
		empty: false,
		crash: false,
		players: false,
		players_limit: 16,
		volume: 100, // percent
	};
	g_settings.pings = Object.assign({}, defaults, g_settings.pings || {});
	for (const old of ["unplayed_next", "fav_next", "next_map_names"]) {
		delete g_settings.pings[old]; // replaced by "early"
	}
	let s = g_settings.pings;
	for (const kind of PING_KINDS) {
		let key = "sound_" + kind;
		if (s.sound != undefined) {
			s[key] = s.sound; // from when one sound was used for every ping
		}
		if (s[key] != PING_NO_SOUND && !PING_SOUNDS.includes(s[key])) {
			s[key] = defaults[key];
		}
	}
	delete s.sound;
	return g_settings.pings;
}

// "a, b,c" -> ["a", "b", "c"], lowercase, without empty entries
function split_ping_list(text) {
	return text.split(",").map(s => s.trim().toLowerCase()).filter(s => s.length);
}

function is_in_server() {
	return g_steamid > 1 && g_player_data.some(p => p.steamid64 == g_steamid);
}

function pings_allowed() {
	let s = get_ping_settings();
	return s.in_game || !is_in_server();
}

// Pings, if pings are allowed now. kind = one of PING_KINDS, for its sound. chat_message = the chat
// message that triggered it, if any, and text what it says. Otherwise text is added to chat as a new
// message, with map (if given, and in text) clickable. Either way it's added to the ping history.
// always = ping even while pings are off for being in the server. key = what tells the ping apart
// from others, for one that mustn't ping twice.
function trigger_ping(kind, text, chat_message, map, always, key) {
	if (!always && !pings_allowed()) {
		return;
	}

	let message = chat_message;
	if (chat_message) {
		chat_message.classList.add("ping_msg", "important");
	} else {
		add_message(0, "", "", text, Date.now(), WEBMSG_CHAT_TYPE_PING);
		message = document.getElementById("chat_box_messages").lastElementChild;
		if (message) {
			message.classList.add("ping_msg", "important");
			let content = message.querySelector(".chat_msg_content");
			content.textContent = "";
			let icon = document.createElement("span");
			icon.className = "ping_icon";
			icon.title = "Ping settings";
			icon.addEventListener("click", open_pings_dialog);
			content.appendChild(icon);
			append_ping_text(content, text, map);
		}
	}

	add_ping_history(text, map, message, key);
	play_ping_sound(kind);
	set_ping_badge(true);
}

// adds text to elem, with map (if given, and in text) clickable
function append_ping_text(elem, text, map) {
	let at = map ? text.indexOf(map) : -1;
	if (at < 0) {
		elem.appendChild(document.createTextNode(text));
		return;
	}
	
	// opens the map's profile, like the map names in map change messages
	let name = document.createElement("span");
	name.className = "map-name";
	name.textContent = map;
	name.setAttribute("map", map);
	name.addEventListener("click", map_clicked);
	elem.appendChild(document.createTextNode(text.substring(0, at)));
	elem.appendChild(name);
	elem.appendChild(document.createTextNode(text.substring(at + map.length)));
}

// Ping history: the newest PING_HISTORY_MAX pings, kept between visits. A ping is read once the page
// is clicked while its chat message can be seen, or chat is scrolled to show it. One whose message
// isn't in chat anymore (the page was reloaded, or the server changed) is dismissed by hand instead.

function load_ping_history() {
	try {
		let history = JSON.parse(localStorage.getItem("ping_history") || "[]");
		g_ping_history = Array.isArray(history) ? history : [];
	} catch (e) {
		g_ping_history = [];
	}
}

function save_ping_history() {
	localStorage.setItem("ping_history", JSON.stringify(g_ping_history));
}

function add_ping_history(text, map, message, key) {
	let id = g_ping_history.reduce((max, ping) => Math.max(max, ping.id), 0) + 1;
	g_ping_history.push({id: id, time: Date.now(), text: text, map: map || "", read: false, key: key || ""});
	if (g_ping_history.length > PING_HISTORY_MAX) {
		g_ping_history.splice(0, g_ping_history.length - PING_HISTORY_MAX);
	}
	if (message) {
		g_ping_messages.set(id, message);
	}
	save_ping_history();
	update_unread_pings();
}

// the ping's chat message, if it's still in chat
function get_ping_message(ping) {
	let message = g_ping_messages.get(ping.id);
	if (message && !message.isConnected) {
		g_ping_messages.delete(ping.id);
		return undefined;
	}
	return message;
}

function get_unread_pings() {
	return g_ping_history.filter(ping => !ping.read);
}

function mark_pings_read(pings) {
	if (!pings.length) {
		return;
	}
	for (const ping of pings) {
		ping.read = true;
		g_ping_messages.delete(ping.id);
	}
	save_ping_history();
	update_unread_pings();
}

// marks the unread pings whose chat messages can be seen now as read
function mark_visible_pings_read() {
	if (document.visibilityState != "visible") {
		return;
	}
	let box = document.getElementById("chat_box_messages").getBoundingClientRect();
	mark_pings_read(get_unread_pings().filter(ping => {
		let message = get_ping_message(ping);
		if (!message) {
			return false;
		}
		let rect = message.getBoundingClientRect();
		let overlap = Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top);
		return rect.height > 0 && overlap >= rect.height / 2;
	}));
}

// the time a ping happened, like the chat's timestamps
function format_ping_time(time) {
	let date = new Date(time);
	let text;
	if (g_settings.timestamps == "24hr") {
		text = date.getHours().toString().padStart(2, "0") + ":" + date.getMinutes().toString().padStart(2, "0");
	} else {
		text = date.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit", hour12: true});
		if (g_settings.timestamps == "12hrc") {
			text = text.replace(" AM", "a").replace(" PM", "p");
		}
	}
	if (date.toDateString() != new Date().toDateString()) {
		text = date.toLocaleDateString(undefined, {month: "short", day: "numeric"}) + " " + text;
	}
	return text;
}

// shows the unread pings icon if there are any, and fills its list. Like the tab's badge, the icon
// stays until the page is clicked, once there are no unread pings left.
function update_unread_pings() {
	let unread = get_unread_pings();
	let button = document.getElementById("ping_unread_button");
	if (unread.length) {
		button.classList.remove("hidden");
	}
	document.getElementById("ping_unread_count").textContent = unread.length || "";
	button.title = unread.length + " unread ping" + (unread.length == 1 ? "" : "s");
	
	let list = document.getElementById("ping_unread_items");
	list.textContent = "";
	for (const ping of unread.slice().reverse()) {
		let message = get_ping_message(ping);
		let row = document.createElement("div");
		row.className = "ping_unread_item";
		
		let time = document.createElement("span");
		time.className = "ping_unread_time";
		time.textContent = format_ping_time(ping.time);
		row.appendChild(time);
		
		let text = document.createElement("span");
		text.className = "ping_unread_text";
		append_ping_text(text, ping.text, ping.map);
		row.appendChild(text);
		
		if (message) {
			row.classList.add("in_chat");
			row.title = "Show it in chat";
			row.addEventListener("click", (event) => {
				if (event.target.classList.contains("map-name")) {
					return;
				}
				show_ping_message(message);
				dismiss_unread_icon();
			});
		} else {
			let dismiss = document.createElement("button");
			dismiss.className = "ping_dismiss";
			dismiss.textContent = "Dismiss";
			dismiss.title = "This message isn't in chat anymore";
			dismiss.addEventListener("click", () => {
				mark_pings_read([ping]);
				dismiss_unread_icon();
			});
			row.appendChild(dismiss);
		}
		list.appendChild(row);
	}
}

// scrolls chat to a ping's message, which then counts as seen
function show_ping_message(message) {
	let chatbox = document.getElementById("chat_box_messages");
	let box = chatbox.getBoundingClientRect();
	let rect = message.getBoundingClientRect();
	chatbox.scrollTop += rect.top - box.top - (box.height - rect.height) / 2;
	mark_visible_pings_read();
}

// called for clicks. Hides the unread pings icon if they've all been read.
function dismiss_unread_icon() {
	if (get_unread_pings().length == 0) {
		document.getElementById("ping_unread_button").classList.add("hidden");
		document.getElementById("ping_unread_list").classList.add("hidden");
	}
}

function toggle_unread_pings() {
	let list = document.getElementById("ping_unread_list");
	if (list.classList.contains("hidden")) {
		update_unread_pings(); // messages may have left chat since it was filled
	}
	list.classList.toggle("hidden");
}

function init_ping_history() {
	load_ping_history();
	
	// a click marks the pings that can be seen as read, and so does scrolling them into view. Other
	// scrolling (new messages scrolling chat to the bottom) doesn't.
	let user_input_time = 0;
	let pointer_down = false;
	let user_input = () => { user_input_time = Date.now(); };
	document.addEventListener("pointerdown", () => {
		pointer_down = true; // maybe dragging the scrollbar
		mark_visible_pings_read();
		dismiss_unread_icon();
	}, true);
	document.addEventListener("pointerup", () => { pointer_down = false; }, true);
	document.addEventListener("pointercancel", () => { pointer_down = false; }, true);
	let chatbox = document.getElementById("chat_box_messages");
	for (const type of ["wheel", "touchmove", "keydown"]) {
		document.addEventListener(type, user_input, {capture: true, passive: true});
	}
	chatbox.addEventListener("scroll", () => {
		if (pointer_down || Date.now() - user_input_time < 1000) {
			mark_visible_pings_read();
		}
	});
	
	document.getElementById("ping_unread_button").addEventListener("click", (event) => {
		event.stopPropagation();
		toggle_unread_pings();
	});
	let list = document.getElementById("ping_unread_list");
	list.addEventListener("click", (event) => event.stopPropagation());
	document.addEventListener("click", () => list.classList.add("hidden"));
	
	update_unread_pings();
}

function play_ping_sound(kind, force) {
	let now = Date.now();
	if (!force && now - g_ping_state.last_sound < PING_SOUND_COOLDOWN) {
		return;
	}
	g_ping_state.last_sound = now;

	let sound = get_ping_settings()["sound_" + kind];
	if (sound == PING_NO_SOUND) {
		return;
	}
	let audio = new Audio("sound/" + sound + ".wav");
	audio.volume = Math.min(Math.max(get_ping_settings().volume, 0), 100) / 100;
	audio.play().catch(error => {
		// browsers block sound until the page has been clicked at least once
		console.log("Couldn't play the ping sound:", error);
	});
}

function get_tab_icon() {
	return document.querySelector("link[rel~='icon']");
}

// Points the tab's icon at href. The link is replaced rather than changed, because Chrome may go
// back to the icon the page loaded with when the title changes (with the player count) otherwise.
function set_tab_icon(href) {
	let old = get_tab_icon();
	let link = document.createElement("link");
	link.rel = "icon";
	link.href = href;
	if (old) {
		old.replaceWith(link);
	} else {
		document.head.appendChild(link);
	}
}

// Draws a red dot on the tab's icon, or restores it
function set_ping_badge(show) {
	let link = get_tab_icon();
	if (!link || show == g_ping_state.badge) {
		return;
	}
	if (!g_ping_state.icon_href) {
		g_ping_state.icon_href = link.href;
	}
	g_ping_state.badge = show;
	g_ping_state.badge_href = "";

	if (!show) {
		set_tab_icon(g_ping_state.icon_href);
		return;
	}

	let img = new Image();
	img.onload = function() {
		if (!g_ping_state.badge) {
			return; // dismissed while loading
		}
		const size = 32;
		let canvas = document.createElement("canvas");
		canvas.width = canvas.height = size;
		let ctx = canvas.getContext("2d");
		ctx.drawImage(img, 0, 0, size, size);
		ctx.beginPath();
		ctx.arc(size*0.8, size*0.8, size*0.17, 0, 2*Math.PI); // bottom right
		ctx.fillStyle = "#f00";
		ctx.fill();
		ctx.lineWidth = 2;
		ctx.strokeStyle = "#fff";
		ctx.stroke();
		g_ping_state.badge_href = canvas.toDataURL("image/png");
		set_tab_icon(g_ping_state.badge_href);
	};
	img.src = "icon/favicon32.png"; // a copy of favicon.ico's 32x32 icon, since not every browser draws .ico files
}

// called when the tab's title changes. Sets the badge again, in case the browser dropped it.
function reapply_ping_badge() {
	if (g_ping_state.badge && g_ping_state.badge_href) {
		set_tab_icon(g_ping_state.badge_href);
	}
}

function dismiss_ping_badge() {
	set_ping_badge(false);
}

// called for every chat message added. Only live chat from another player (in the game or web chat)
// can ping, not messages from the map or the server.
function ping_check_chat(chat_container, steamid64, msg, msgType) {
	let from_player = msgType == WEBMSG_CHAT_TYPE_NORMAL || msgType == WEBMSG_CHAT_TYPE_BAD_GUY || msgType == WEBMSG_CHAT_TYPE_WEB_USER;
	if (!g_ping_state.live || !from_player || !msg.startsWith(";name;: ") || steamid64 == g_steamid
		|| chat_container.classList.contains("muted_chat")) {
		return;
	}

	let words = split_ping_list(get_ping_settings().words);
	if (!words.length) {
		return;
	}

	let message = msg.substring(";name;: ".length);
	let text = message.toLowerCase();
	for (const word of words) {
		// whole words only, so "ping" doesn't match "shopping"
		let escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		if (new RegExp("(?<![\\p{L}\\p{N}_])" + escaped + "(?![\\p{L}\\p{N}_])", "u").test(text)) {
			let name = chat_container.querySelector(".player_name");
			trigger_ping("chat", (name ? name.textContent + ": " : "") + message, chat_container);
			return;
		}
	}
}

// called for every chat message added. A player's .report, which only the admin is sent, always
// pings, with the chat sound. Also from the chat history, so a report made while the admin was away
// isn't missed, but only once: the ping history remembers it.
function ping_check_report(chat_container, msg, msgType, time) {
	if (msgType != WEBMSG_CHAT_TYPE_SERVER || !/^;name; submitted a .* report/.test(msg)) {
		return;
	}
	
	let key = "report:" + time + ":" + msg;
	let old = g_ping_history.find(ping => ping.key == key);
	if (old) {
		if (!old.read) {
			g_ping_messages.set(old.id, chat_container); // it's back in chat after a reload
			update_unread_pings();
		}
		return;
	}
	
	let name = chat_container.querySelector(".player_name");
	let text = msg.replace(";name;", name ? name.textContent : "Someone");
	trigger_ping("report", text, chat_container, undefined, true, key);
	let ping = g_ping_history.find(ping => ping.key == key);
	if (ping) {
		ping.time = Number(time); // when it was reported, for the unread pings list
		save_ping_history();
		update_unread_pings();
	}
}

function get_series(mapname) {
	return g_map_cycle.find(series => series.includes(mapname)) || [mapname];
}

// own stats for a map's series, if known
function get_own_map_stats(mapname) {
	let state = g_steamid > 1 ? g_player_states[g_steamid] : undefined;
	return state ? state.mapstats[get_series(mapname)[0]] : undefined;
}

function is_unplayed_map(mapname) {
	let stats = get_own_map_stats(mapname);
	return stats != undefined && stats.totalPlays == 0;
}

function is_favorite_map(mapname) {
	let stats = get_own_map_stats(mapname);
	return stats != undefined && stats.rating == 3;
}

// Why a map pings, or "" if it doesn't. A series pings for its first map when it's unplayed or
// favorited (that's the map its stats are for), and for any of its maps by name.
function get_map_ping_reason(map) {
	let s = get_ping_settings();
	let first = get_series(map)[0] == map;
	if (split_ping_list(s.map_names).includes(map.toLowerCase())) {
		return "a map you asked to be pinged for";
	} else if (first && s.fav_load && is_favorite_map(map)) {
		return "a map you favorited";
	} else if (first && s.unplayed_load && is_unplayed_map(map)) {
		return "a map you haven't played";
	}
	return "";
}

// called when map info is received
function ping_check_map_change() {
	let previous = g_ping_state.map;
	let map = g_current_map;
	g_ping_state.map = map;
	
	// a map that pinged as the next map doesn't ping again when it loads
	let pinged_early = g_ping_state.early_pinged.has(map);
	g_ping_state.early_pinged.clear();
	
	if (previous == undefined || previous == map || pinged_early) {
		return; // the first map info since connecting, not a map change
	}
	
	let reason = get_map_ping_reason(map);
	if (reason) {
		trigger_ping("map", map + " has loaded, " + reason + ".", undefined, map);
	}
}

// called every few seconds. With "before it loads" checked, a map that would ping when it loads pings
// when it's the next map instead: once half the current map's median time has passed, 2 minutes into
// the last map of a series (a series has one median time, for all its maps), or right away for a map
// partway through a series. If that doesn't happen before it loads (the map was finished early, or
// had no median time), it pings when it loads.
async function ping_check_next_map() {
	let s = get_ping_settings();
	let next = g_next_map;
	if (!s.early || !g_current_map || !next || g_ping_state.map != g_current_map
		|| g_ping_state.early_pinged.has(next) || !get_map_ping_reason(next)) {
		return;
	}
	
	if (get_series(next)[0] == next) {
		let series = get_series(g_current_map);
		if (series[series.length-1] != g_current_map) {
			return; // a new series is only next on the last map of this one
		}
		
		let delay = PING_NEXT_MAP_SERIES_DELAY;
		if (series.length == 1) {
			let data = await load_map_stats();
			let stats = data ? data["maps"][g_current_map] : undefined;
			if (!stats || !stats.median_time) {
				return;
			}
			delay = stats.median_time * PING_NEXT_MAP_FRACTION;
		}
		
		if (Date.now()/1000 - Number(g_map_start_time) < delay) {
			return;
		}
	}
	
	// the map and settings may have changed while the stats downloaded
	let reason = get_map_ping_reason(next);
	if (!reason || next != g_next_map || g_ping_state.map != g_current_map || g_ping_state.early_pinged.has(next)) {
		return;
	}
	
	g_ping_state.early_pinged.add(next);
	trigger_ping("map", "The next map is " + next + ", " + reason + ".", undefined, next);
}

// called when the player list is received
function ping_check_players() {
	let old_count = g_ping_state.player_count;
	let count = g_player_data.length;
	g_ping_state.player_count = count;
	if (old_count < 0) {
		return; // the first list since connecting
	}

	let s = get_ping_settings();
	if (s.empty && old_count > 0 && count == 0) {
		trigger_ping("server", "The server is empty.");
	}

	let limit = parseInt(s.players_limit);
	if (s.players && old_count <= limit && count > limit && Date.now() - g_ping_state.last_players_ping >= PING_PLAYERS_COOLDOWN) {
		g_ping_state.last_players_ping = Date.now();
		trigger_ping("server", count + " players are in the server.");
	}
}

// called when the connection to the server is lost (it closed, or stopped responding)
function ping_connection_lost() {
	g_ping_state.live = false;
	if (g_ping_state.outage) {
		return;
	}
	g_ping_state.outage = true;
	g_ping_state.lost_time = Date.now();
}

// called for every chat message added. The server says in chat when it crashed or updated. That's
// usually before the page has reconnected, so it comes in the chat history, which pings for it if
// it's from after the connection was lost.
function ping_check_crash(chat_container, msg, msgType, time) {
	if (msgType != WEBMSG_CHAT_TYPE_SERVER || !get_ping_settings().crash
		|| !(msg.includes("The server crashed") || msg.includes("The server updated"))) {
		return;
	}
	
	const CLOCK_SLACK = 60*1000; // the server's clock and this one's may differ
	let after_loss = g_ping_state.lost_time && Number(time) >= g_ping_state.lost_time - CLOCK_SLACK;
	let key = time + ":" + msg;
	if (!(g_ping_state.live || after_loss) || g_ping_state.crash_pinged == key) {
		return;
	}
	
	g_ping_state.crash_pinged = key;
	g_ping_state.lost_time = 0;
	trigger_ping("server", msg.trim(), chat_container);
}

// called when something is received from the server
function ping_connection_ok() {
	g_ping_state.outage = false;
}

// called when the chat history has been received (the server's auth message follows it)
function ping_chat_live() {
	g_ping_state.live = true;
}

// called when the connection opens. Chat history and the player list are sent again, so they
// shouldn't ping. The map is kept, so a different map after the server restarts still pings.
function ping_connection_opened() {
	g_ping_state.live = false;
	g_ping_state.player_count = -1;
}

// called when switching servers, so the new server's first map info and player list don't ping
function pings_reset() {
	g_ping_state.outage = false;
	g_ping_state.lost_time = 0;
	g_ping_state.live = false;
	g_ping_state.map = undefined;
	g_ping_state.player_count = -1;
	g_ping_state.early_pinged.clear();
}

function open_pings_dialog() {
	let s = get_ping_settings();
	let get = (id) => document.getElementById(id);
	for (const kind of PING_KINDS) {
		get("ping_sound_" + kind).value = s["sound_" + kind];
	}
	get("ping_in_game").checked = s.in_game;
	get("ping_words").value = s.words;
	get("ping_unplayed_load").checked = s.unplayed_load;
	get("ping_fav_load").checked = s.fav_load;
	get("ping_map_names").value = s.map_names;
	get("ping_early").checked = s.early;
	get("ping_empty").checked = s.empty;
	get("ping_crash").checked = s.crash;
	get("ping_players").checked = s.players;
	get("ping_players_limit").value = s.players_limit;
	get("ping_volume").value = s.volume;
	show_ping_volume();
	get("ping_reports").classList.toggle("settings_hidden", g_steamid != PING_ADMIN_ID);
	get("pings_popup").style.display = "flex";
}

function show_ping_volume() {
	document.getElementById("ping_volume_value").textContent = document.getElementById("ping_volume").value + "%";
}

function close_pings_dialog() {
	document.getElementById("pings_popup").style.display = "none";
}

function save_ping_settings() {
	let s = get_ping_settings();
	let get = (id) => document.getElementById(id);
	for (const kind of PING_KINDS) {
		s["sound_" + kind] = get("ping_sound_" + kind).value;
	}
	s.in_game = get("ping_in_game").checked;
	s.words = get("ping_words").value;
	s.unplayed_load = get("ping_unplayed_load").checked;
	s.fav_load = get("ping_fav_load").checked;
	s.map_names = get("ping_map_names").value;
	s.early = get("ping_early").checked;
	s.empty = get("ping_empty").checked;
	s.crash = get("ping_crash").checked;
	s.players = get("ping_players").checked;
	let limit = parseInt(get("ping_players_limit").value);
	s.players_limit = isNaN(limit) || limit < 0 ? 0 : limit;
	s.volume = parseInt(get("ping_volume").value);
	show_ping_volume();
	save_settings();
}

function init_pings() {
	get_ping_settings();

	for (const kind of PING_KINDS) {
		let sound_select = document.getElementById("ping_sound_" + kind);
		for (const file of [PING_NO_SOUND].concat(PING_SOUNDS)) {
			let option = document.createElement("option");
			option.value = file;
			option.textContent = file;
			sound_select.appendChild(option);
		}
		sound_select.addEventListener("change", () => play_ping_sound(kind, true));
		document.getElementById("ping_test_" + kind).addEventListener("click", () => play_ping_sound(kind, true));
	}

	let popup = document.getElementById("pings_popup");
	popup.querySelectorAll("input, select").forEach(el => {
		el.addEventListener("change", save_ping_settings);
		el.addEventListener("input", save_ping_settings);
	});
	// a chat ping at the new volume, once the slider is let go
	document.getElementById("ping_volume").addEventListener("change", () => play_ping_sound("chat", true));
	document.getElementById("pings_close").addEventListener("click", close_pings_dialog);
	popup.addEventListener("click", (event) => {
		if (event.target == popup) {
			close_pings_dialog(); // clicked outside the dialog
		}
	});
	document.getElementById("open_pings").addEventListener("click", (event) => {
		document.getElementById("chat_settings_menu").classList.add("hidden");
		event.stopPropagation();
		open_pings_dialog();
	});

	// focusing the tab or clicking anywhere dismisses the badge
	window.addEventListener("focus", dismiss_ping_badge);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState == "visible" && document.hasFocus()) {
			dismiss_ping_badge();
		}
	});
	document.addEventListener("pointerdown", dismiss_ping_badge, true);
	let title = document.querySelector("title");
	if (title) {
		let last_title = document.title;
		new MutationObserver(() => {
			if (document.title != last_title) {
				last_title = document.title;
				reapply_ping_badge();
			}
		}).observe(title, {childList: true, characterData: true, subtree: true});
	}

	setInterval(ping_check_next_map, 5000);
	init_ping_history();
}
