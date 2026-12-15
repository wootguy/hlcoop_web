const WEBAPP_VERSION = 5;

var g_bans = {};
var g_mutes = {};

var g_game_id = "hl";
var data_repo_count = 32;
var data_repo_domain = "https://wootdata.github.io/";

var g_server_configs = {
	Public: {
		server_url: 'wss://w00tguy.ddns.net:3000/',
		fastdl_url: 'https://w00tguy.ddns.net/',
		// HLTV stream (hltv.stream_port) for the live view. The player downloads files from
		// https://<host>/, so this must be the hostname the fastdl certificate is for.
		hltv_address: 'w00tguy.ddns.net:27055'
	},
	Stage: {
		server_url: 'wss://w00tguy.ddns.net:3001/',
		fastdl_url: 'https://w00tguy.ddns.net/',
		hltv_address: 'w00tguy.ddns.net:27056'
	},
	Local: {
		server_url: 'ws://localhost:3000/',
		fastdl_url: '/',
		hltv_address: '127.0.0.1:28015'
	}
}

var g_server_config = g_server_configs.Public;
//var g_server_config = g_server_configs.Local;

function set_badge(id, recentTime, rankDiv, mapsPlayed, mapsMultiPlayed, totalMaps, banReason) {
	rankDiv.classList.remove("hidden");
	
	if (banReason) {
		rankDiv.title = "PUNISHED - " + banReason;
		rankDiv.src = "icon/skull.png";
	}
	else if (id == g_most_active_id) {
		rankDiv.title = "ADDICT - The most active player in the past 2 weeks.";
		rankDiv.src = "icon/hot.png";
	}
	else if (!mapsPlayed || mapsPlayed < 10) {
		rankDiv.title = "NEWB - Played fewer than 10 maps";
		rankDiv.src = "icon/newb.png";
	}
	else if (recentTime > 0 && recentTime < 60*60) {
		rankDiv.title = "RUSTY - Less than 1 hour of playtime in the past 2 weeks.";
		rankDiv.src = "icon/rusty.png";
	}
	else if (mapsMultiPlayed >= totalMaps) {
		rankDiv.title = "AUTIST - Played every map 10+ times";
		rankDiv.src = "icon/rank_5.png";
	}
	else if (mapsPlayed >= totalMaps) {
		rankDiv.title = "MASTER - Played every map";
		rankDiv.src = "icon/rank_4.png";
	}
	else if (mapsPlayed >= 600) {
		rankDiv.title = "VETERAN - Played 600+ maps";
		rankDiv.src = "icon/rank_3.png";
	}
	else if (mapsPlayed >= 300) {
		rankDiv.title = "REGULAR - Played 300+ maps";
		rankDiv.src = "icon/rank_2.png";
	}
	else if (mapsPlayed >= 100) {
		rankDiv.title = "NOVICE - Played 100+ maps";
		rankDiv.src = "icon/rank_1.png";
	}
	else {
		rankDiv.classList.add("hidden");
	}
}

function format_age(secondsPassed, oneUnitOnly, longUnits, maxUnit) {
	let seconds = secondsPassed;
	let minutes = Math.floor(secondsPassed / 60);
	let hours = Math.floor(secondsPassed / (60*60));
	let days = Math.floor(secondsPassed / (60*60*24));
	let months = Math.floor(days / 30);
	let years = Math.floor(days / 365);
	
	let yearUnit = longUnits ? (years != 1 ? " years" : " year") : "y";
	let monthUnit = longUnits ? (months != 1 ? " months" : " month") : "mo";
	let dayUnit = longUnits ? (days != 1 ? " days" : " day") : "d";
	let hourUnit = longUnits ? (hours != 1 ? " hours" : " hour") : "h";
	let minuteUnit = longUnits ? (minutes != 1 ? " minutes" : " minute") : "m";
	let secondUnit = longUnits ? (seconds != 1 ? " seconds" : " second") : "s";
	let separator = longUnits ? ", " : " ";
	let minUnit = oneUnitOnly ? 2 : 1;
	
	if (years > 0 && (!maxUnit || maxUnit >= 5)) {
		if (oneUnitOnly) {
			let val = Math.round(days / 365);
			return "" + val.toLocaleString() + ((val != 1) ? " years" : " year");
		} else {
			return "" + years + yearUnit + separator + (months % 12) + monthUnit;
		}
	}
	else if (months >= 2 && (!maxUnit || maxUnit >= 4)) {
		if (oneUnitOnly) {
			let val = Math.round(days / 30);
			return "" + val.toLocaleString() + ((val != 1) ? " months" : " month");
		} else {
			return "" + months + monthUnit + separator + (days % 30) + dayUnit;
		}
	}
	else if ((days >= 1 || (!oneUnitOnly && hours > 48)) && (!maxUnit || maxUnit >= 3)) {
		if (oneUnitOnly) {
			let val = Math.round(hours / 24);
			return "" + val.toLocaleString() + ((val != 1) ? " days" : " day");
		} else {
			return "" + days + dayUnit + separator + (hours % 24) + hourUnit;
		}
	}
	else if (hours >= 1 && (!maxUnit || maxUnit >= 2)) {
		if (oneUnitOnly) {
			return "" + hours.toLocaleString() + hourUnit;
		} else {
			return "" + hours + hourUnit + separator + (minutes % 60) + minuteUnit;
		}
	}
	else if (minutes >= 1 && (!maxUnit || maxUnit >= 1)) {
		if (oneUnitOnly) {
			return "" + minutes + minuteUnit;
		} else {
			return "" + minutes + minuteUnit + separator + (seconds % 60) + secondUnit;
		}
	}
	else {
		return "" + seconds + secondUnit;
	}
}

function steamid64_to_steamid(steam64) {
	const base = BigInt("76561197960265728");
	let id = BigInt(steam64) - base;

	const Y = id % 2n;
	const Z = (id - Y) / 2n;

	return `STEAM_0:${Y}:${Z}`;
}

function hash_code(str) {
	var hash = 0;

	for (var i = 0; i < str.length; i++) {
		var char = str.charCodeAt(i);
		hash = ((hash<<5)-hash)+char;
		hash = hash % 15485863; // prevent hash ever increasing beyond 31 bits

	}
	return hash;
}

// The close button does the same thing as clicking outside the profile, which each page handles.
function init_profile_close_button(profile) {
	profile.getElementsByClassName("profile_close")[0].addEventListener('click', function() {
		profile.click();
	});
}

async function load_shared_html() {
	await fetch("player_profile.html?v=4")
	  .then(res => res.text())
	  .then(html => {
		document.getElementById("player_profile").innerHTML = html;
		init_profile_close_button(document.getElementById("player_profile"));
	});
}

// The game recolors a model's DM_Base and remap textures by replacing the hue of some of their palette
// entries with the player's top and bottom colors. A preview can't be recolored that way, so modelguy
// saves a mask with it (<model>_mask.png: red where the top color applies, green for the bottom), and
// the same hue replacement is done on those pixels of the preview. Lighting scales a pixel's color
// evenly, which keeps its hue and saturation, so this matches the game's look. The mask is shrunk like
// the preview, so a pixel's red and green (times its alpha) say how much of it each color covers.
var g_pmodel_colors_gen = 0;
var g_pmodel_colors_url = null;

// xash3d-fwgs Image_PaletteHueReplace, for one color (0-1 floats) and a 0-255 game color
function hue_replace(r, g, b, color) {
	let hue = color * (360 / 255);
	let maxcol = Math.max(r, g, b);
	let mincol = Math.min(r, g, b);
	if (maxcol == 0)
		return [r, g, b];

	let val = maxcol;
	let sat = (maxcol - mincol) / maxcol;
	mincol = val * (1 - sat);

	if (hue <= 120) {
		b = mincol;
		if (hue < 60) {
			r = val;
			g = mincol + hue * (val - mincol) / (120 - hue);
		} else {
			g = val;
			r = mincol + (120 - hue) * (val - mincol) / hue;
		}
	} else if (hue <= 240) {
		r = mincol;
		if (hue < 180) {
			g = val;
			b = mincol + (hue - 120) * (val - mincol) / (240 - hue);
		} else {
			b = val;
			g = mincol + (240 - hue) * (val - mincol) / (hue - 120);
		}
	} else {
		g = mincol;
		if (hue < 300) {
			b = val;
			r = mincol + (hue - 240) * (val - mincol) / (360 - hue);
		} else {
			r = val;
			b = mincol + (360 - hue) * (val - mincol) / (hue - 240);
		}
	}
	return [r, g, b];
}

function load_cors_image(url) {
	return new Promise((resolve, reject) => {
		let img = new Image();
		img.crossOrigin = "anonymous";
		img.onload = () => resolve(img);
		img.onerror = reject;
		img.src = url;
	});
}

// the image's pixels, scaled to the given size if there is one
function get_image_pixels(img, width, height) {
	let canvas = document.createElement("canvas");
	canvas.width = width || img.naturalWidth;
	canvas.height = height || img.naturalHeight;
	let ctx = canvas.getContext("2d");
	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
	return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

// shows the preview in the player's colors, if they're known and the model has a mask
function setup_pmodel_colors(player_profile, model_path, state) {
	let gen = ++g_pmodel_colors_gen;
	let img = player_profile.getElementsByClassName("pmodel_img")[0];
	let topColor = state.topcolor;
	let bottomColor = state.bottomcolor;

	if (!model_path || typeof topColor != "number" || typeof bottomColor != "number")
		return;

	Promise.all([load_cors_image(model_path + "_large.png"), load_cors_image(model_path + "_mask.png")]).then(([preview, mask]) => {
		if (gen != g_pmodel_colors_gen)
			return;

		// the mask is saved at the size the model was rendered at, before the preview was shrunk
		let original = get_image_pixels(preview);
		let maskData = get_image_pixels(mask, original.width, original.height).data;
		let dst = original.data;
		let recolored = 0;
		for (let i = 0; i < maskData.length; i += 4) {
			// how much of the pixel each color covers
			let alpha = maskData[i+3] / 255;
			let wt = maskData[i] / 255 * alpha;
			let wb = maskData[i+1] / 255 * alpha;
			if (wt + wb < 0.02 || dst[i+3] == 0)
				continue;
			let r = dst[i] / 255, g = dst[i+1] / 255, b = dst[i+2] / 255;
			let t = wt > 0 ? hue_replace(r, g, b, topColor) : [r, g, b];
			let bo = wb > 0 ? hue_replace(r, g, b, bottomColor) : [r, g, b];
			dst[i] = (r + wt * (t[0] - r) + wb * (bo[0] - r)) * 255;
			dst[i+1] = (g + wt * (t[1] - g) + wb * (bo[1] - g)) * 255;
			dst[i+2] = (b + wt * (t[2] - b) + wb * (bo[2] - b)) * 255;
			recolored++;
		}
		if (!recolored)
			return;

		let canvas = document.createElement("canvas");
		canvas.width = original.width;
		canvas.height = original.height;
		canvas.getContext("2d").putImageData(original, 0, 0);
		canvas.toBlob(blob => {
			if (gen != g_pmodel_colors_gen || !blob)
				return;
			if (g_pmodel_colors_url)
				URL.revokeObjectURL(g_pmodel_colors_url);
			g_pmodel_colors_url = URL.createObjectURL(blob);
			img.src = g_pmodel_colors_url;
		});
	}).catch(() => {});
}

function get_repo_url(model_name) {
	var repoId = hash_code(model_name) % data_repo_count;
	return data_repo_domain + g_game_id + "models_data_" + repoId + "/";
}

function get_client_details_tip(steamid) {
	let clientStr_tip = "Client details are unknown. This player either hasn't joined recently or failed to respond to client queries.";
	
	if (steamid in g_player_clients) {
		let deetz = g_player_clients[steamid];
		
		clientStr_tip = "Mod: " + deetz.modStr + "\n";
		
		clientStr_tip += "OS: ";
		if (deetz.os == 1) {
			clientStr_tip += "Windows";
		} else if (deetz.os == 2) {
			clientStr_tip += "Linux";
		}
		
		clientStr_tip += "\nEngine: " + deetz.engStr;
		
		clientStr_tip += "\nRenderer: ";
		if (deetz.renderer == 1) {
			clientStr_tip += "OpenGL";
		} else if (deetz.renderer == 2) {
			clientStr_tip += "Software";
		}
	}
	
	return clientStr_tip;
}

function load_profile_mutes() {
	let player_profile = document.getElementById("player_profile");
	
	if (g_mutes && g_mutes[g_opened_profile_id]) {
		let mutebits = g_mutes[g_opened_profile_id];
		player_profile.getElementsByClassName("mute_text")[0].checked = (mutebits & FL_MUTE_TEXT) != 0;
		player_profile.getElementsByClassName("mute_voice")[0].checked = (mutebits & FL_MUTE_VOICE) != 0;
		player_profile.getElementsByClassName("mute_model")[0].checked = (mutebits & FL_MUTE_MODEL) != 0;
		player_profile.getElementsByClassName("mute_spray")[0].checked = (mutebits & FL_MUTE_SPRAY) != 0;
		
		player_profile.getElementsByClassName("pmodel_img")[0].classList.toggle("muted", (mutebits & FL_MUTE_MODEL) != 0);
		player_profile.getElementsByClassName("spray_img")[0].classList.toggle("muted", (mutebits & FL_MUTE_SPRAY) != 0);
	} else {
		player_profile.getElementsByClassName("mute_text")[0].checked = false;
		player_profile.getElementsByClassName("mute_voice")[0].checked = false;
		player_profile.getElementsByClassName("mute_model")[0].checked = false;
		player_profile.getElementsByClassName("mute_spray")[0].checked = false;
		
		player_profile.getElementsByClassName("pmodel_img")[0].classList.toggle("muted", false);
		player_profile.getElementsByClassName("spray_img")[0].classList.toggle("muted", false);
	}
}

// state = the player's state, if it isn't in g_player_states
function open_player_profile(event, state) {
	let clickedId = event.currentTarget.getAttribute("id");
	if (!clickedId)
		clickedId = event.currentTarget.parentElement.parentElement.getAttribute("steamid");
	let player_profile = document.getElementById("player_profile");
	g_opened_profile_id = clickedId;
	let is_own_profile = clickedId == g_steamid;

	if (!state) {
		state = g_player_states[clickedId];
	}
	const avatar = "https://avatars.steamstatic.com/" + state.steamAvatar;
	let spray = g_server_config.fastdl_url + "sprays/" + clickedId + ".png";
	let firstSeenDate = new Date(state.firstSeen*1000);
	let lastSeenDate = new Date(state.lastSeen*1000);
	let today = Math.floor(Date.now() / 1000);
	
	if (state.sprayBanReason) {
		spray = "icon/spray_banned.png";
	}
	
	if (state.firstSeen == 0) {
		firstSeenDate = new Date(); // new state just joined today
	}
	if (state.lastSeen == 0) {
		lastSeenDate = new Date(); // new state just joined today
	}
	
	let firstSeenText = firstSeenDate.toLocaleString(undefined, {
		year: 'numeric', 
		month: 'short', 
		day: 'numeric'
	});
	
	let lastSeenText = lastSeenDate.toLocaleString(undefined, {
		year: 'numeric', 
		month: 'short', 
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric'
	});
	let lastSeenAge = today - state.lastSeen;
	let firstSeenDesc = "";
	
	if (state.lastSeen == 0) {
		firstSeenText = "Never";
		lastSeenAge = "Never";
		lastSeenText = firstSeenDesc = "This player has never joined the server."
	}
	else if (lastSeenAge < 60*60*24) {
		lastSeenAge = "Today";
	} else {
		lastSeenAge = format_age(lastSeenAge, true, true) + " ago";
	}
	
	const lang = (state.language in g_languages) ? g_languages[state.language] : state.language;
	let percentPlayed = Math.floor((state.mapsPlayed / g_map_total) * 100);
	let mapsPlayed = state.mapsPlayed + " / " + g_map_total + " (" + percentPlayed + "%)";
	if (!g_map_total) {
		mapsPlayed = "" + state.mapsPlayed; // the map count isn't known yet
	}
	let steamlink = "<a href=\"https://steamcommunity.com/profiles/" + clickedId + "\" target=\"_blank\">" + steamid64_to_steamid(clickedId) + "</a>";
	
	let clientStr = "Unknown";
	
	if (clickedId in g_player_clients) {
		if (g_player_clients[clickedId].modStr)
			clientStr = g_player_clients[clickedId].modStr;
	}
	
	let clientStr_tip = get_client_details_tip(clickedId);
	
	player_profile.style.display = "block";
	player_profile.getElementsByClassName("avatar_img")[0].src = avatar;
	player_profile.getElementsByClassName("spray_img")[0].src = spray + "?t=" + state.salt;
	player_profile.getElementsByClassName("lang")[0].textContent = lang;
	player_profile.getElementsByClassName("name")[0].textContent = state.name;
	player_profile.getElementsByClassName("steam_name")[0].textContent = state.steamName;
	player_profile.getElementsByClassName("steam_id")[0].innerHTML = steamlink;
	player_profile.getElementsByClassName("maps_played")[0].textContent = mapsPlayed;
	player_profile.getElementsByClassName("like_cooldown")[0].value = state.likeCooldown;
	player_profile.getElementsByClassName("like_cooldown")[0].disabled = !is_own_profile;
	player_profile.getElementsByClassName("mute_text")[0].disabled = is_own_profile || g_steamid <= 1 || g_is_stats_page;
	player_profile.getElementsByClassName("mute_voice")[0].disabled = is_own_profile || g_steamid <= 1 || g_is_stats_page;
	player_profile.getElementsByClassName("mute_model")[0].disabled = is_own_profile || g_steamid <= 1 || g_is_stats_page;
	player_profile.getElementsByClassName("mute_spray")[0].disabled = is_own_profile || g_steamid <= 1 || g_is_stats_page;
	player_profile.getElementsByClassName("play_time")[0].textContent = format_age(state.totalPlayTime, true, true, 2);
	player_profile.getElementsByClassName("play_time")[0].title = format_age(state.totalPlayTime, false, true, 2) + " (" + format_age(state.totalPlayTime, true, true, 3) + ")";
	player_profile.getElementsByClassName("play_time_recent")[0].textContent = format_age(state.recentPlayTime, true, true, 2);
	player_profile.getElementsByClassName("play_time_recent")[0].title = format_age(state.recentPlayTime, false, true, 2);
	player_profile.getElementsByClassName("first_seen")[0].textContent = firstSeenText;
	player_profile.getElementsByClassName("first_seen")[0].title = firstSeenDesc;
	player_profile.getElementsByClassName("last_seen")[0].textContent = lastSeenAge;
	player_profile.getElementsByClassName("last_seen")[0].title = lastSeenText;
	player_profile.getElementsByClassName("client_type")[0].textContent = clientStr;
	player_profile.getElementsByClassName("client_type")[0].title = clientStr_tip;
	
	let bans = g_bans[clickedId];
	if (bans) {
		player_profile.classList.add("punished");
		player_profile.getElementsByClassName("punish-count")[0].textContent = bans.punish_count;
		player_profile.getElementsByClassName("punish-count")[0].title = bans.punish_desc;
		let age = player_profile.getElementsByClassName("punish-age")[0];
		
		let firstSeenDate = new Date(bans.last_punish*1000);		
		if (bans.last_punish == 0) {
			firstSeenDate = new Date(); // new state just joined today
		}
		let firstSeenText = firstSeenDate.toLocaleString(undefined, {
			year: 'numeric', 
			month: 'short', 
			day: 'numeric'
		});
		let firstSeenAge = today - bans.last_punish;
		if (firstSeenAge < 60*60*24) {
			age.textContent = "Today";
		} else {
			age.textContent = "(" + format_age(firstSeenAge, true, true) + " ago)";
			age.title = firstSeenText;
		}
	}  else {
		player_profile.classList.remove("punished");
		player_profile.getElementsByClassName("punish-count")[0].textContent = "0";
		player_profile.getElementsByClassName("punish-age")[0].textContent = "";
	}
	
	load_profile_mutes();
	
	if (state.sprayBanReason) {
		player_profile.getElementsByClassName("spray_img")[0].title = 'This player lost their spray privilege.\n\nBan reason: "' + state.sprayBanReason + '"';
	} else {
		player_profile.getElementsByClassName("spray_img")[0].title = "";
	}
	
	let model_name = state.model;
	let pmodel_img_src = get_repo_url(model_name) + "models/player/" + model_name + "/" + model_name + "_large.png";
	if (!model_name) {
		pmodel_img_src = "icon/missing_pmodel.png";
		model_name = "<missing data>"
	}
	player_profile.getElementsByClassName("pmodel_img")[0].src = pmodel_img_src;
	player_profile.getElementsByClassName("pmodel_name")[0].textContent = model_name;
	setup_pmodel_colors(player_profile, state.model ? get_repo_url(state.model) + "models/player/" + state.model + "/" + state.model : null, state);
	
	let alias_list = player_profile.getElementsByClassName("alias_details")[0].querySelector('tbody');
	alias_list.innerHTML = "";
	
	for (let i = 0; i < state.aliases.length; i++) {
		let alias = state.aliases[i];
		let lastUsed = alias.lastUsed*24*60*60*1000;
		let firstUsed = alias.firstUsed*24*60*60*1000;
		const deltaTime = Number(new Date()) - Number(lastUsed);
		let timeSince = format_age(deltaTime/1000, true) + " ago";
		let timeUsed = format_age(alias.timeUsed, true, true, 2);
		
		const lastUseDate = new Date(lastUsed);
		let lastUseText = lastUseDate.toLocaleString(undefined, {
			year: 'numeric', 
			month: 'short',
			day: 'numeric'
		});
		
		const firstUseDate = new Date(firstUsed);
		let firstUseText = firstUseDate.toLocaleString(undefined, {
			year: 'numeric', 
			month: 'short',
			day: 'numeric'
		});
		
		if (!g_is_stats_page && alias.name == state.name) {
			lastUseText = "Now";
		}
		
		let nameCell = document.createElement('td');
		nameCell.textContent = alias.name;
		nameCell.title = alias.name;
		
		let timeUsedCell = document.createElement('td');
		timeUsedCell.textContent = timeUsed;
		timeUsedCell.title = "First used: " + firstUseText + "\nLast used: " + lastUseText;
		
		let row = alias_list.insertRow(alias_list.rows.length);
		row.appendChild(nameCell);
		row.appendChild(timeUsedCell);
	}
	
	// for phone layout
	let scrollContent = document.getElementById("player_profile").getElementsByClassName("info_container")[0];
	scrollContent.scrollTop = 0;
}

async function downloadJson(url) {
	try {
		console.log("Downloading: " + url);
		const response = await fetch(url);
		
		// Check if the response is OK
		if (!response.ok) {
			throw new Error(`HTTP error! Status: ${response.status}`);
		}
		
		// Parse the response as JSON
		const data = await response.json();
		
		// Log or return the JSON object
		return data;
	} catch (error) {
		console.error('Error downloading or parsing JSON:', error);
	}
}

// Map info, loaded once: first map of each series -> { maps, link, category, authors, porters }
var g_map_info_promise;
function load_map_info() {
	if (!g_map_info_promise) {
		g_map_info_promise = downloadJson("mapdb.json").then(data => {
			let info = {};
			if (data) {
				for (let i = 0; i < data.length; i++) {
					info[data[i].maps[0]] = data[i];
				}
			} else {
				g_map_info_promise = undefined; // failed, try again next time
			}
			return info;
		});
	}
	return g_map_info_promise;
}

// The text shown for a map's porters, from its mapdb.json entry (undefined if it has none).
// Returns "" if they aren't known.
function get_map_porters_text(info) {
	if (info && info.authors && !info.porters) {
		return "N/A"; // a map with a known author that no one ported was made for Half-Life
	}
	return (info && info.porters) || "";
}

// Steam IDs of the porters whose names open their player profiles, by lowercase name
const g_porter_ids = {
	"mmm": "76561197973813289",
	"w00tguy": "76561197970806204",
	"w00tguy123": "76561197970806204", // w00tguy's SCMapDB name
	"wayne": "76561198258095400",
	"inbachi": "76561198144402303",
	"white knight": "76561197962405042",
	"sniperhawk": "76561197990314009",
	"glitch31415": "76561199447039556",
};

// Downloads the player database, for the profiles of players the page has no state for.
// Returns a promise of the states by steam ID (empty if the download fails), loaded once.
var g_player_db_promise;
function load_player_db() {
	if (!g_player_db_promise) {
		g_player_db_promise = parse_player_db().catch(error => {
			console.error("Failed to load the player database:", error);
			g_player_db_promise = undefined; // try again next time
			return {};
		});
	}
	return g_player_db_promise;
}

async function parse_player_db() {
	let states = {};
	const url = g_server_config.fastdl_url + "files/playerdb_all.txt?t=" + Date.now();
	const res = await fetch(url);
	const text = await res.text();
	const lines = text.split(/\r?\n/);
	const salt = new Date().getTime();
	
	for (const line of lines) {
		const parts = line.split("\\");
		
		if (parts.length < 12) {
			continue;
		}
		
		let aliases = [];
		for (let i = 12; i < parts.length; i += 4) {
			aliases.push({
				firstUsed: parseInt(parts[i]),
				lastUsed: parseInt(parts[i+1]),
				timeUsed: parseInt(parts[i+2]),
				name: parts[i+3]
			});
		}
		
		let id = BigInt(parts[0]);
		states[id] = {
			id: id,
			mapsPlayed: parts[1],
			mapsMultiPlayed: parts[2],
			totalPlayTime: parts[3],
			recentPlayTime: parts[4],
			firstSeen: parts[5],
			lastSeen: parts[6],
			model: parts[7],
			steamAvatar: parts[8],
			steamName: parts[9],
			language: parts[10],
			name: parts[11],
			aliases: aliases,
			salt: salt
		};
	}
	return states;
}

// Opens a porter's player profile, from the page's player states if it has one for them,
// otherwise from the player database.
async function open_porter_profile(steamid) {
	let state = g_player_states[steamid];
	if (!state) {
		state = (await load_player_db())[steamid];
	}
	if (state) {
		open_player_profile({ currentTarget: { getAttribute: () => steamid } }, state);
	}
}

// Fills the element with the porters' (or authors') names, the ones with known profiles clickable.
function show_porters(elem, porters) {
	elem.textContent = "";
	// names are separated by commas, and may be followed by a note in brackets, like "Name (Sven port)"
	for (const part of porters.split(/(,\s*)/)) {
		let match = part.match(/^(.*?)(\s*\(.*\))?$/);
		let steamid = g_porter_ids[match[1].toLowerCase()];
		if (!steamid) {
			elem.appendChild(document.createTextNode(part));
			continue;
		}
		
		let link = document.createElement("span");
		link.className = "porter-link";
		link.textContent = match[1];
		link.addEventListener("click", () => open_porter_profile(steamid));
		elem.appendChild(link);
		if (match[2]) {
			elem.appendChild(document.createTextNode(match[2]));
		}
	}
}

// Downloads the stats of every map, with the values the map stats page and map profiles show.
// Stats are per series, by the name of its first map. Returns undefined if the download fails.
// The download is reused for MAP_STATS_CACHE_TIME, so opening map profiles doesn't download it each time.
const MAP_STATS_CACHE_TIME = 10*60*1000;
var g_map_stats_cache = { url: "", time: 0, promise: undefined };
function load_map_stats() {
	let url = g_server_config.fastdl_url + "files/map_stats.json";
	let cache = g_map_stats_cache;
	if (cache.promise && cache.url == url && Date.now() - cache.time < MAP_STATS_CACHE_TIME) {
		return cache.promise;
	}
	
	let promise = download_map_stats(url).then(data => {
		if (!data && cache.promise == promise) {
			cache.promise = undefined; // failed, try again next time
		}
		return data;
	});
	cache.url = url;
	cache.time = Date.now();
	cache.promise = promise;
	return promise;
}

async function download_map_stats(url) {
	let data = await downloadJson(url + "?t=" + Date.now());
	if (!data) {
		return undefined;
	}
	
	for (const [key, value] of Object.entries(data["maps"])) {
		value["name"] = key;
		value["likefavs"] = value["likes"] + value["favorites"];
		
		let shift = value["likefavs"] - value["dislikes"];
		value["rating"] = shift > 0 ? "+" + shift : shift;
		value["win_rate"] = 100 - Math.round((value["rtvs"] / value["plays"]) * 100);
	}
	
	return data;
}

function get_map_rating_tip(dat) {
	return "Total ratings: " + (dat.likefavs + dat.dislikes)
		+ "\nPositive: " + dat.likefavs
		+ "\nNegative: " + dat.dislikes;
}

function get_map_plays_tip(dat) {
	return "Plays: " + dat.plays + "\nRTVs: " + dat.rtvs;
}

function show_map_duration(div, dat) {
	if (dat.median_time != 0) {
		div.textContent = format_age(dat.median_time, false, false, 2);
		
		// leaving out the fastest time for now because it's counting the times I did a changelevel command
		// to test something and there's no way to differentiate that from normal level changes
		//div.title = "Median: " + format_age(dat.median_time, false, true, 2)
		//					+ "\nFastest: " + format_age(dat.fastest_time, false, true, 2);
		
		div.title = format_age(dat.median_time, false, true, 2);
	} else {
		div.textContent = "--";
		div.title = "This map has never been completed. The map may be new, or another map was appended to this series.";
	}
}

function show_map_install_date(div, dat) {
	let age = Math.floor(Date.now() / 1000) - dat.first_seen;
	if (dat.first_seen == 0 || age < 60*60*24) {
		div.textContent = "Today";
		div.title = "";
	} else {
		div.textContent = format_age(age, true, true) + " ago";
		div.title = new Date(dat.first_seen*1000).toLocaleString(undefined, {
			year: 'numeric', 
			month: 'short', 
			day: 'numeric'
		});
	}
}

async function load_map_profile_html() {
	let map_profile = document.getElementById("map_profile");
	let res = await fetch("map_profile.html?v=11");
	map_profile.innerHTML = await res.text();
	init_profile_close_button(map_profile);
	
	map_profile.addEventListener('click', function() {
		map_profile.style.display = "none";
		g_opened_map_profile = "";
	});
	map_profile.getElementsByClassName("content")[0].addEventListener('click', function(event) {
		event.stopPropagation();
	});
}

// Downloads a map's mission briefing from fastdl. Returns "" if it doesn't have one.
async function load_map_briefing(mapname) {
	// in the order that the game server looks for them
	let files = await Promise.all(["_motd", "", "_readme"].map(async function(suffix) {
		try {
			let res = await fetch(g_server_config.fastdl_url + "maps/" + encodeURIComponent(mapname) + suffix + ".txt");
			if (!res.ok) {
				return "";
			}
			let data = await res.arrayBuffer();
			try {
				return new TextDecoder("utf-8", { fatal: true }).decode(data);
			} catch (e) {
				return new TextDecoder("windows-1252").decode(data); // most old maps
			}
		} catch (e) {
			return "";
		}
	}));
	
	// without the blank lines at the start and end
	let text = files.find(text => text.trim().length) || "";
	return text.replace(/^(\s*\n)+/, "").trimEnd();
}

var g_opened_map_profile = "";

// series = every map in the map's series, if known. Otherwise it comes from mapdb.json.
// stats = the map's entry from load_map_stats, if already loaded. Otherwise it's downloaded.
async function open_map_profile(mapname, series, stats) {
	let map_profile = document.getElementById("map_profile");
	let get = (name) => map_profile.getElementsByClassName(name)[0];
	if (!get("content")) {
		return; // map_profile.html hasn't loaded yet
	}
	
	let first_map = series && series.length ? series[0] : mapname;
	g_opened_map_profile = mapname;
	
	// hidden until it loads, so the last profile's preview isn't shown meanwhile (its container is black)
	let thumb = get("map_thumb");
	let thumb_url = new URL("img/" + first_map + ".jpg", document.baseURI).href;
	if (thumb.src != thumb_url || !thumb.complete || !thumb.naturalWidth) {
		thumb.style.visibility = "hidden";
		thumb.onload = function() {
			thumb.style.visibility = "";
		};
		thumb.onerror = function() {
			thumb.onerror = null;
			thumb.src = "img/missing_preview.png";
		};
		thumb.src = thumb_url;
	}
	
	let show_series = function(maps) {
		get("series_length").textContent = maps.length + (maps.length == 1 ? " map" : " maps");
		get("series_length").title = maps.join("\n"); // the maps, in the order they're played
	};
	
	let stat_names = ["rating", "winrate", "duration", "installed"];
	let show_stat_text = function(text) {
		stat_names.forEach(function(name) {
			get(name).textContent = text;
			get(name).title = "";
		});
		get("rate-count").textContent = "";
		get("rating_cell").title = "";
		get("rating").classList.remove("positive", "negative");
		get("play-count").textContent = "";
		get("winrate_cell").title = "";
	};
	
	get("name").textContent = mapname;
	get("map_link").textContent = "Loading...";
	get("category").textContent = "Loading...";
	get("authors").textContent = "Loading...";
	get("porters").textContent = "Loading...";
	if (series && series.length) {
		show_series(series);
	} else {
		get("series_length").textContent = "Loading...";
		get("series_length").title = "";
	}
	show_stat_text("Loading...");
	get("briefing").textContent = "Loading...";
	get("briefing").classList.add("empty");
	map_profile.style.display = "block";
	get("content").scrollTop = 0;
	get("briefing").scrollTop = 0;
	
	load_map_briefing(mapname).then(async function(text) {
		if (!text && first_map != mapname) {
			text = await load_map_briefing(first_map); // often only the first map in a series has one
		}
		if (g_opened_map_profile != mapname) {
			return;
		}
		get("briefing").textContent = text || "This map has no briefing.";
		get("briefing").classList.toggle("empty", !text);
		get("briefing").scrollTop = 0;
	});
	
	load_map_info().then(function(map_info) {
		if (g_opened_map_profile != mapname) {
			return; // closed, or another map's profile was opened
		}
		
		let info = map_info[first_map];
		if (!(series && series.length)) {
			if (info && info.maps && info.maps.length) {
				show_series(info.maps);
			} else {
				get("series_length").textContent = "Not available";
				get("series_length").title = "";
			}
		}
		
		get("category").textContent = (info && info.category) || "Not available";
		show_porters(get("authors"), (info && info.authors) || "Not available");
		show_porters(get("porters"), get_map_porters_text(info) || "Not available");
		
		get("map_link").textContent = "";
		if (info && info.link) {
			let link = document.createElement("a");
			link.href = "http://scmapdb.wikidot.com/map:" + info.link;
			link.target = "_blank";
			link.textContent = info.link;
			get("map_link").appendChild(link);
		} else {
			get("map_link").textContent = "Not available";
		}
	});
	
	if (!stats) {
		let data = await load_map_stats();
		if (g_opened_map_profile != mapname) {
			return;
		}
		stats = data ? data["maps"][first_map] : undefined;
	}
	if (!stats) {
		show_stat_text("Not available");
		return;
	}
	
	get("rating").textContent = stats.rating;
	get("rating").classList.toggle("positive", stats.likefavs > stats.dislikes);
	get("rating").classList.toggle("negative", stats.likefavs < stats.dislikes);
	get("rate-count").textContent = "/" + (stats.likefavs + stats.dislikes);
	get("rating_cell").title = get_map_rating_tip(stats);
	get("winrate").textContent = stats.win_rate + "%";
	get("play-count").textContent = "/" + stats.plays;
	get("winrate_cell").title = get_map_plays_tip(stats);
	show_map_duration(get("duration"), stats);
	show_map_install_date(get("installed"), stats);
}

function init_common() {
	let dropdown = document.getElementsByClassName("dropdown")[0];
	let dropdown_menu = document.getElementById("stats_dropdown");
	dropdown.addEventListener('click', () => {
		dropdown_menu.classList.toggle('hidden');
	});
	
	document.addEventListener('click', (event) => {
		if (!dropdown.contains(event.target)) {
			dropdown_menu.classList.add('hidden');
		}
	});

	init_update_check();
}

// Tells the viewer when the site has been updated since the page loaded. Every few minutes this asks
// the server (HEAD, skipping the browser cache) for the version of this page, its scripts and
// stylesheets, and the live view's player. If any of them changed, a green notice appears under the
// header links. GitHub Pages gives every file the deploy time as its ETag and Last-Modified, so any
// new commit shows the notice (the dashboard puts it in the top-left corner instead, outside the phone
// layout), not only ones that change WEBAPP_VERSION. Pages' CDN caches files for up to 10 minutes, so
// the notice can lag a deploy, but it never shows before the new files are live.
// Pages' servers don't all stamp a deploy with the same second, so the same file can come back as
// W/"6af53d16-4905" from one and W/"6af53d17-4905" from the next (the ETag is the modified time and
// the size, in hex). Times that close count as the same version.
const UPDATE_CHECK_INTERVAL = 5*60*1000;
const UPDATE_TIME_TOLERANCE = 30; // seconds

function init_update_check() {
	let urls = [location.href.split('#')[0]];
	document.querySelectorAll("script[src], link[rel=stylesheet][href]").forEach(function(el) {
		urls.push(el.src || el.href);
	});
	if (document.getElementById("live_view")) {
		urls.push(new URL("player/bspguy.js", location.href).href);
		urls.push(new URL("player/bspguy.wasm", location.href).href);
	}
	urls = [...new Set(urls)].filter(function(url) {
		return new URL(url).origin === location.origin;
	});

	let baseline = {}; // url -> version seen when the page loaded
	let lastCheck = 0;
	let found = false;

	async function file_version(url) {
		try {
			let res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
			if (!res.ok) {
				return undefined;
			}
			return res.headers.get('ETag') || res.headers.get('Last-Modified') || res.headers.get('Content-Length') || undefined;
		} catch (e) {
			return undefined; // offline, try again next time
		}
	}

	// splits a version into its time (seconds) and size, if it's a Pages ETag or a Last-Modified date
	function parse_version(ver) {
		let m = ver.match(/^(?:W\/)?"([0-9a-f]+)-([0-9a-f]+)"$/i);
		if (m) {
			return { time: parseInt(m[1], 16), size: m[2] };
		}
		let time = Date.parse(ver);
		return isNaN(time) ? undefined : { time: time / 1000, size: "" };
	}

	function same_version(a, b) {
		if (a === b) {
			return true;
		}
		let pa = parse_version(a);
		let pb = parse_version(b);
		if (!pa || !pb) {
			return false;
		}
		return pa.size === pb.size && Math.abs(pa.time - pb.time) <= UPDATE_TIME_TOLERANCE;
	}

	async function check() {
		if (found) {
			return;
		}
		lastCheck = Date.now();
		let versions = await Promise.all(urls.map(file_version));
		for (let i = 0; i < urls.length; i++) {
			let ver = versions[i];
			if (ver === undefined) {
				continue;
			}
			if (baseline[urls[i]] === undefined) {
				baseline[urls[i]] = ver;
			} else if (!same_version(baseline[urls[i]], ver)) {
				console.log("Update available: " + urls[i] + " changed from " + baseline[urls[i]] + " to " + ver);
				show_update_notice();
				return;
			}
		}
	}

	function show_update_notice() {
		found = true;
		let notice = document.createElement("div");
		notice.id = "update_notice";
		notice.textContent = "Update available. Click to refresh.";
		notice.title = "Click to refresh";
		notice.addEventListener('click', function() {
			location.reload();
		});
		let links = document.getElementById("server_link_container");
		if (links) {
			links.after(notice);
		} else {
			document.body.prepend(notice);
		}
	}

	check();
	setInterval(check, UPDATE_CHECK_INTERVAL);
	// timers are throttled in background tabs, so also check when the viewer comes back to the tab
	document.addEventListener('visibilitychange', function() {
		if (document.visibilityState === 'visible' && Date.now() - lastCheck > 60*1000) {
			check();
		}
	});
}

function get_punish_desc(ban, omitDate, omitReason) {
	let punishDate = new Date(ban.start*1000);		
	if (ban.start == 0) {
		punishDate = new Date(); // new state just joined today
	}
	let punishDateText = punishDate.toLocaleString(undefined, {
		year: 'numeric', 
		month: 'short', 
		day: 'numeric'
	});
	
	let dur = format_age(ban.minutes * 60, true, true);
	if (dur.endsWith("s")) {
		dur = dur.slice(0, -1);
	}
	
	banTime = !omitDate ? ("on " + punishDateText) : "";
	banReason = !omitReason ? (" for '" + ban.reason + "'") : "";
	
	if (ban.punishment == "kick") {
		return "kicked " + banTime + banReason;
	} else if (ban.punishment == "ban") {
		return dur + " ban " + banTime + banReason;
	} else {
		return dur + " " + ban.punishment + " " + banTime + banReason;
	}
}

function apply_bans(data) {
	const now = Math.floor(Date.now() / 1000);
	
	for (const [key, value] of Object.entries(data["bans"])) {									
		let ban = value[value.length-1];
		
		g_bans[key] = {};
		
		if (ban.start + ban.minutes*60 > now && g_player_states[key]) {
			// for stats page
			g_player_states[key]["banned"] = get_punish_desc(ban);
			if (ban.punishment == "spray ban") {
				g_player_states[key].sprayBanReason = ban.reason;
			}
		}
		
		g_bans[key]["punish_count"] = value.length;
		g_bans[key]["last_punish"] = 0;
		g_bans[key]["last_punish_reason"] = "";
		g_bans[key]["punish_desc"] = "Punishments:";
	
		for (let i = 0; i < value.length; i++) {
			let ban = value[i];
			
			if (ban.start > g_bans[key]["last_punish"]) {
				g_bans[key]["last_punish"] = ban.start;
				g_bans[key]["last_punish_reason"] = ban.reason;
			}
			
			g_bans[key]["punish_desc"] += "\n" + get_punish_desc(ban);
		}
		
		if (data["ban_notes"][key]) {
			g_bans[key]["punish_desc"] += "\n\nw00tguy notes:\n" + data["ban_notes"][key]["notes"];
		}
	}
}

async function load_bans() {
	const url = g_server_config.fastdl_url + "files/bans.json?t=" + Date.now();
	
	await fetch(url)
		.then(response => response.json())
		.then(data => {
			apply_bans(data);
		})
		.catch(error => {
			console.error('Failed to load JSON:', error);
		});
}

const g_languages = {
  "ab": "Abkhaz",
  "ace": "Acehnese",
  "ach": "Acholi",
  "af": "Afrikaans",
  "sq": "Albanian",
  "alz": "Alur",
  "am": "Amharic",
  "ar": "Arabic",
  "hy": "Armenian",
  "as": "Assamese",
  "awa": "Awadhi",
  "ay": "Aymara",
  "az": "Azerbaijani",
  "ban": "Balinese",
  "bm": "Bambara",
  "ba": "Bashkir",
  "eu": "Basque",
  "btx": "Batak Karo",
  "bts": "Batak Simalungun",
  "bbc": "Batak Toba",
  "be": "Belarusian",
  "bem": "Bemba",
  "bn": "Bengali",
  "bew": "Betawi",
  "bho": "Bhojpuri",
  "bik": "Bikol",
  "bs": "Bosnian",
  "br": "Breton",
  "bg": "Bulgarian",
  "bua": "Buryat",
  "yue": "Cantonese",
  "ca": "Catalan",
  "ceb": "Cebuano",
  "ny": "Chichewa (Nyanja)",
  "zh-cn": "Chinese (Simplified)",
  "zh-tw": "Chinese (Traditional)",
  "cv": "Chuvash",
  "co": "Corsican",
  "crh": "Crimean Tatar",
  "hr": "Croatian",
  "cs": "Czech",
  "da": "Danish",
  "din": "Dinka",
  "dv": "Divehi",
  "doi": "Dogri",
  "dov": "Dombe",
  "nl": "Dutch",
  "dz": "Dzongkha",
  "en": "English",
  "eo": "Esperanto",
  "et": "Estonian",
  "ee": "Ewe",
  "fj": "Fijian",
  "fil": "Filipino (Tagalog)",
  "tl": "Filipino (Tagalog)",
  "fi": "Finnish",
  "fr": "French",
  "fr-fr": "French (French)",
  "fr-ca": "French (Canadian)",
  "fy": "Frisian",
  "ff": "Fulfulde",
  "gaa": "Ga",
  "gl": "Galician",
  "lg": "Ganda (Luganda)",
  "ka": "Georgian",
  "de": "German",
  "el": "Greek",
  "gn": "Guarani",
  "gu": "Gujarati",
  "ht": "Haitian Creole",
  "cnh": "Hakha Chin",
  "ha": "Hausa",
  "haw": "Hawaiian",
  "iw": "Hebrew",
  "he": "Hebrew",
  "hil": "Hiligaynon",
  "hi": "Hindi",
  "hmn": "Hmong",
  "hu": "Hungarian",
  "hrx": "Hunsrik",
  "is": "Icelandic",
  "ig": "Igbo",
  "ilo": "Iloko",
  "id": "Indonesian",
  "ga": "Irish",
  "it": "Italian",
  "ja": "Japanese",
  "jw": "Javanese",
  "jv": "Javanese",
  "kn": "Kannada",
  "pam": "Kapampangan",
  "kk": "Kazakh",
  "km": "Khmer",
  "cgg": "Kiga",
  "rw": "Kinyarwanda",
  "ktu": "Kituba",
  "gom": "Konkani",
  "ko": "Korean",
  "kri": "Krio",
  "ku": "Kurdish (Kurmanji)",
  "ckb": "Kurdish (Sorani)",
  "ky": "Kyrgyz",
  "lo": "Lao",
  "ltg": "Latgalian",
  "la": "Latin",
  "lv": "Latvian",
  "lij": "Ligurian",
  "li": "Limburgan",
  "ln": "Lingala",
  "lt": "Lithuanian",
  "lmo": "Lombard",
  "luo": "Luo",
  "lb": "Luxembourgish",
  "mk": "Macedonian",
  "mai": "Maithili",
  "mak": "Makassar",
  "mg": "Malagasy",
  "ms": "Malay",
  "ms-arab": "Malay (Jawi)",
  "ml": "Malayalam",
  "mt": "Maltese",
  "mi": "Maori",
  "mr": "Marathi",
  "chm": "Meadow Mari",
  "mni-mtei": "Meiteilon (Manipuri)",
  "min": "Minang",
  "lus": "Mizo",
  "mn": "Mongolian",
  "my": "Myanmar (Burmese)",
  "nr": "Ndebele (South)",
  "new": "Nepalbhasa (Newari)",
  "ne": "Nepali",
  "nso": "Northern Sotho (Sepedi)",
  "no": "Norwegian",
  "nus": "Nuer",
  "oc": "Occitan",
  "or": "Odia (Oriya)",
  "om": "Oromo",
  "pag": "Pangasinan",
  "pap": "Papiamento",
  "ps": "Pashto",
  "fa": "Persian",
  "pl": "Polish",
  "pt": "Portuguese",
  "pt-pt": "Portuguese (Portugal)",
  "pt-br": "Portuguese (Brazil)",
  "pa": "Punjabi",
  "pa-arab": "Punjabi (Shahmukhi)",
  "qu": "Quechua",
  "rom": "Romani",
  "ro": "Romanian",
  "rn": "Rundi",
  "ru": "Russian",
  "sm": "Samoan",
  "sg": "Sango",
  "sa": "Sanskrit",
  "gd": "Scots Gaelic",
  "sr": "Serbian",
  "st": "Sesotho",
  "crs": "Seychellois Creole",
  "shn": "Shan",
  "sn": "Shona",
  "scn": "Sicilian",
  "szl": "Silesian",
  "sd": "Sindhi",
  "si": "Sinhala (Sinhalese)",
  "sk": "Slovak",
  "sl": "Slovenian",
  "so": "Somali",
  "es": "Spanish",
  "su": "Sundanese",
  "sw": "Swahili",
  "ss": "Swati",
  "sv": "Swedish",
  "tg": "Tajik",
  "ta": "Tamil",
  "tt": "Tatar",
  "te": "Telugu",
  "tet": "Tetum",
  "th": "Thai",
  "ti": "Tigrinya",
  "ts": "Tsonga",
  "tn": "Tswana",
  "tr": "Turkish",
  "tk": "Turkmen",
  "ak": "Twi (Akan)",
  "uk": "Ukrainian",
  "ur": "Urdu",
  "ug": "Uyghur",
  "uz": "Uzbek",
  "vi": "Vietnamese",
  "cy": "Welsh",
  "xh": "Xhosa",
  "yi": "Yiddish",
  "yo": "Yoruba",
  "yua": "Yucatec Maya",
  "zu": "Zulu"
};


const countryCodes = {
    "AF": "Afghanistan",
    "AX": "Åland Islands",
    "AL": "Albania",
    "DZ": "Algeria",
    "AS": "American Samoa",
    "AD": "Andorra",
    "AO": "Angola",
    "AI": "Anguilla",
    "AQ": "Antarctica",
    "AG": "Antigua and Barbuda",
    "AR": "Argentina",
    "AM": "Armenia",
    "AW": "Aruba",
    "AU": "Australia",
    "AT": "Austria",
    "AZ": "Azerbaijan",
    "BS": "Bahamas",
    "BH": "Bahrain",
    "BD": "Bangladesh",
    "BB": "Barbados",
    "BY": "Belarus",
    "BE": "Belgium",
    "BZ": "Belize",
    "BJ": "Benin",
    "BM": "Bermuda",
    "BT": "Bhutan",
    "BO": "Bolivia",
    "BQ": "Bonaire, Sint Eustatius and Saba",
    "BA": "Bosnia and Herzegovina",
    "BW": "Botswana",
    "BR": "Brazil",
    "IO": "British Indian Ocean Territory",
    "BN": "Brunei Darussalam",
    "BG": "Bulgaria",
    "BF": "Burkina Faso",
    "BI": "Burundi",
    "CV": "Cabo Verde",
    "KH": "Cambodia",
    "CM": "Cameroon",
    "CA": "Canada",
    "KY": "Cayman Islands",
    "CF": "Central African Republic",
    "TD": "Chad",
    "CL": "Chile",
    "CN": "China",
    "CX": "Christmas Island",
    "CC": "Cocos (Keeling) Islands",
    "CO": "Colombia",
    "KM": "Comoros",
    "CG": "Congo",
    "CD": "Congo, Democratic Republic of the",
    "CK": "Cook Islands",
    "CR": "Costa Rica",
    "CI": "Côte d'Ivoire",
    "HR": "Croatia",
    "CU": "Cuba",
    "CW": "Curaçao",
    "CY": "Cyprus",
    "CZ": "Czechia",
    "DK": "Denmark",
    "DJ": "Djibouti",
    "DM": "Dominica",
    "DO": "Dominican Republic",
    "EC": "Ecuador",
    "EG": "Egypt",
    "SV": "El Salvador",
    "GQ": "Equatorial Guinea",
    "ER": "Eritrea",
    "EE": "Estonia",
    "SZ": "Eswatini",
    "ET": "Ethiopia",
    "FK": "Falkland Islands",
    "FO": "Faroe Islands",
    "FJ": "Fiji",
    "FI": "Finland",
    "FR": "France",
    "GF": "French Guiana",
    "PF": "French Polynesia",
    "GA": "Gabon",
    "GM": "Gambia",
    "GE": "Georgia",
    "DE": "Germany",
    "GH": "Ghana",
    "GI": "Gibraltar",
    "GR": "Greece",
    "GL": "Greenland",
    "GD": "Grenada",
    "GP": "Guadeloupe",
    "GU": "Guam",
    "GT": "Guatemala",
    "GG": "Guernsey",
    "GN": "Guinea",
    "GW": "Guinea-Bissau",
    "GY": "Guyana",
    "HT": "Haiti",
    "VA": "Vatican City",
    "HN": "Honduras",
    "HU": "Hungary",
    "IS": "Iceland",
    "IN": "India",
    "ID": "Indonesia",
    "IR": "Iran",
    "IQ": "Iraq",
    "IE": "Ireland",
    "IM": "Isle of Man",
    "IL": "Israel",
    "IT": "Italy",
    "JM": "Jamaica",
    "JP": "Japan",
    "JE": "Jersey",
    "JO": "Jordan",
    "KZ": "Kazakhstan",
    "KE": "Kenya",
    "KI": "Kiribati",
    "KR": "South Korea",
    "KW": "Kuwait",
    "KG": "Kyrgyzstan",
    "LA": "Laos",
    "LV": "Latvia",
    "LB": "Lebanon",
    "LS": "Lesotho",
    "LR": "Liberia",
    "LY": "Libya",
    "LI": "Liechtenstein",
    "LT": "Lithuania",
    "LU": "Luxembourg",
    "MG": "Madagascar",
    "MW": "Malawi",
    "MY": "Malaysia",
    "MV": "Maldives",
    "ML": "Mali",
    "MT": "Malta",
    "MH": "Marshall Islands",
    "MQ": "Martinique",
    "MR": "Mauritania",
    "MU": "Mauritius",
    "MX": "Mexico",
    "FM": "Micronesia",
    "MD": "Moldova",
    "MC": "Monaco",
	"MK": "North Macedonia",
    "MN": "Mongolia",
    "ME": "Montenegro",
    "MA": "Morocco",
    "MZ": "Mozambique",
    "MM": "Myanmar",
    "NA": "Namibia",
    "NR": "Nauru",
    "NP": "Nepal",
    "NL": "Netherlands",
    "NZ": "New Zealand",
    "NI": "Nicaragua",
    "NE": "Niger",
    "NG": "Nigeria",
    "NO": "Norway",
    "OM": "Oman",
    "PK": "Pakistan",
    "PW": "Palau",
    "PS": "Palestine",
    "PA": "Panama",
    "PG": "Papua New Guinea",
    "PY": "Paraguay",
    "PE": "Peru",
    "PH": "Philippines",
    "PL": "Poland",
    "PT": "Portugal",
    "QA": "Qatar",
    "RO": "Romania",
    "RU": "Russia",
    "RW": "Rwanda",
    "WS": "Samoa",
    "SA": "Saudi Arabia",
    "SN": "Senegal",
    "RS": "Serbia",
    "SG": "Singapore",
    "SK": "Slovakia",
    "SI": "Slovenia",
    "ZA": "South Africa",
    "ES": "Spain",
    "LK": "Sri Lanka",
    "SE": "Sweden",
    "CH": "Switzerland",
    "SY": "Syria",
    "TW": "Taiwan",
    "TJ": "Tajikistan",
    "TH": "Thailand",
    "TR": "Turkey",
    "TM": "Turkmenistan",
    "UA": "Ukraine",
    "AE": "United Arab Emirates",
    "GB": "United Kingdom",
    "US": "United States",
    "UY": "Uruguay",
    "UZ": "Uzbekistan",
    "VE": "Venezuela",
    "VN": "Vietnam",
    "YE": "Yemen",
    "ZM": "Zambia",
    "ZW": "Zimbabwe"
};