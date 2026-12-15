var g_map_stats = [];
var g_filtered_map_stats = [];
var g_server_name = "Half-Life Co-op";
var g_update_time = 0;
var result_offset = 0;

// for the player profiles of porters
var g_player_states = {};
var g_map_total = 0;
var g_steamid = 0;
var g_is_stats_page = true;
var g_player_clients = {};

function refresh_update_time() {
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

async function load_misc_data() {
	const url = g_server_config.fastdl_url + "files/playerdb_misc.txt?t=" + Date.now();
	const res = await fetch(url);
	const text = await res.text();
	const lines = text.split(/\r?\n/);
	
	for (const line of lines) {
		const parts = line.split("=");
		const val = parts[1];
		
		if (parts[0] == "maps") {
			g_map_total = parseInt(val);
		} else if (parts[0] == "server_name") {
			g_server_name = val;
			console.log("Server name: " + g_server_name);
		}
	}
	
	document.getElementById('tab_title').textContent = "Map stats - " + g_server_name;
	document.getElementById('server_name').textContent = g_server_name;
}

async function init_player_profile() {
	await load_shared_html();
	
	let player_profile = document.getElementById("player_profile");
	player_profile.addEventListener('click', function() {
		player_profile.style.display = "none";
		player_profile.getElementsByClassName("avatar_img")[0].src = "icon/blank.png";
		player_profile.getElementsByClassName("spray_img")[0].src = "icon/blank.png";
		player_profile.getElementsByClassName("pmodel_img")[0].src = "icon/blank.png";
	});
	player_profile.getElementsByClassName("content")[0].addEventListener('click', function(event) {
		event.stopPropagation();
	});
}

function load_page() {	
	document.getElementsByClassName("result-total")[0].textContent = "" + g_filtered_map_stats.length;
	document.getElementsByClassName("page-start")[0].textContent = "" + (result_offset+1);
	document.getElementsByClassName("page-end")[0].textContent = "" + Math.min(result_offset+results_per_page, g_filtered_map_stats.length);
	
	update_stat_table();
}

function next_page() {
	result_offset += results_per_page;
	if (result_offset >= g_filtered_map_stats.length) {
		result_offset -= results_per_page;
		return;
	}
	load_page();
}

function prev_page() {
	result_offset -= results_per_page;
	if (result_offset < 0) {
		result_offset = 0;
	}
	load_page();
}

function first_page() {
	result_offset = 0;
	load_page();
}

function last_page() {
	if (results_per_page < 1)
		return;
	
	result_offset = 0;
	while (true) {
		result_offset += results_per_page;
		if (result_offset >= g_filtered_map_stats.length) {
			result_offset -= results_per_page;
			break;
		}
	}
	load_page();
}

function sort_generic(name) {
	let all_sorts = [
		document.getElementsByClassName("sort-rating")[0],
		document.getElementsByClassName("sort-plays")[0],
		document.getElementsByClassName("sort-time")[0],
		document.getElementsByClassName("sort-uploaded")[0],
	];
	
	for (let i = 0; i < all_sorts.length; i++) {
		if (all_sorts[i].classList.contains(name)) {
			if (all_sorts[i].classList.contains("dsc")) {
				all_sorts[i].classList.remove("dsc");
				all_sorts[i].classList.add("asc");
			} else {
				all_sorts[i].classList.remove("asc");
				all_sorts[i].classList.add("dsc");
			}
		} else {
			all_sorts[i].classList.remove("dsc");
			all_sorts[i].classList.remove("asc");
		}
	}
	
	sort_ids();
	search_filter();
}

function sort_rating() {
	sort_generic("sort-rating");	
}

function sort_like() {
	sort_generic("sort-like");	
}

function sort_dislike() {
	sort_generic("sort-dislike");	
}

function sort_uploaded() {
	sort_generic("sort-uploaded");	
}

function sort_plays() {
	sort_generic("sort-plays");	
}

function sort_time() {
	sort_generic("sort-time");	
}

function sort_ids() {	
	let sort_rating = document.getElementsByClassName("sort-rating")[0];
	let sort_plays = document.getElementsByClassName("sort-plays")[0];
	let sort_time = document.getElementsByClassName("sort-time")[0];
	let sort_uploaded = document.getElementsByClassName("sort-uploaded")[0];
	
	if (sort_rating.classList.contains("asc")) {
		g_map_stats.sort((a, b) => a.rating - b.rating);
	} else if (sort_rating.classList.contains("dsc")) {
		g_map_stats.sort((a, b) => b.rating - a.rating);
	} else if (sort_time.classList.contains("asc")) {
		g_map_stats.sort((a, b) => a.median_time - b.median_time);
	} else if (sort_time.classList.contains("dsc")) {
		g_map_stats.sort((a, b) => b.median_time - a.median_time);
	} else if (sort_uploaded.classList.contains("asc")) {
		g_map_stats.sort((a, b) => a.first_seen - b.first_seen);
	} else if (sort_uploaded.classList.contains("dsc")) {
		g_map_stats.sort((a, b) => b.first_seen - a.first_seen);
	} else if (sort_plays.classList.contains("asc")) {
		g_map_stats.sort((a, b) => a.win_rate - b.win_rate);
	} else if (sort_plays.classList.contains("dsc")) {
		g_map_stats.sort((a, b) => b.win_rate - a.win_rate);
	}
}

function search_filter() {
	let searchText = document.getElementById("search_bar").value.toLowerCase();
	
	g_filtered_map_stats = [];
	for (let i = 0; i < g_map_stats.length; i++) {
		let dat = g_map_stats[i];
		if (searchText.length && !dat.name.toLowerCase().includes(searchText) && !dat.porters.toLowerCase().includes(searchText)) {
			continue;
		}

		g_filtered_map_stats.push(i);
	}
	
	first_page();
}

function update_stat_table() {
	let table = document.getElementById('stats_table').querySelector('tbody');	
	
	table.innerHTML = "";
	
	for (let i = result_offset; i < g_filtered_map_stats.length && i < result_offset + results_per_page; i++) {
		let dat = g_map_stats[g_filtered_map_stats[i]];
		
		let row = table.insertRow(table.rows.length);
		row.innerHTML = "<tr><td></td><td><a class=\"map-link\"></a></td><td><span class=\"rating\"></span><span class=\"rate-count\"></span></td><td><span class=\"winrate\"></span><span class=\"play-count\"></span></td><td></td><td><span class=\"porters\"></span></td><td></td></tr>";
		
		row.cells[0].textContent = i+1;
		row.cells[1].getElementsByClassName("map-link")[0].textContent = dat.name;
		row.cells[1].getElementsByClassName("map-link")[0].addEventListener("click", function() {
			open_map_profile(dat.name, dat.maps.length ? dat.maps : undefined, dat);
		});
		row.cells[1].title = (dat.maps.length == 1 ? "" : dat.maps.length + " map series:\n") + dat.maps.join("\n");
		row.cells[2].getElementsByClassName("rating")[0].textContent = dat.rating;
		row.cells[2].getElementsByClassName("rating")[0].classList.toggle("positive", dat.likefavs > dat.dislikes);
		row.cells[2].getElementsByClassName("rating")[0].classList.toggle("negative", dat.likefavs < dat.dislikes);
		row.cells[2].getElementsByClassName("rate-count")[0].textContent = "/" + (dat.likefavs + dat.dislikes);
		row.cells[2].title = get_map_rating_tip(dat);
		row.cells[3].getElementsByClassName("winrate")[0].textContent = dat.win_rate + "%";
		row.cells[3].getElementsByClassName("play-count")[0].textContent = "/" + dat.plays;
		row.cells[3].title = get_map_plays_tip(dat);
		
		show_map_duration(row.cells[4], dat);
		show_porters(row.cells[5].getElementsByClassName("porters")[0], dat.porters);
		row.cells[5].title = dat.porters;
		show_map_install_date(row.cells[6], dat);
	}
}

async function setup() {	
	await load_misc_data();

	await load_map_profile_html();
	await init_player_profile();
	load_bans();
	
	let map_info = await load_map_info();
	let data = await load_map_stats();
	if (data) {
		for (const value of Object.values(data["maps"])) {
			let info = map_info[value.name];
			value["maps"] = info ? info.maps : [];
			// a map no one ported was made for Half-Life, so its author is shown in place of its porters
			value["porters"] = (info && (info.porters || info.authors)) || "";
			g_map_stats.push(value);
		}
		
		g_update_time = data["time"];
	}
	
	refresh_update_time();
	setInterval(refresh_update_time, 1000, -1);
	
	let perPageInput = document.getElementById("results_per_page");
	results_per_page = perPageInput.value = 30;
	perPageInput.addEventListener("change", (e) => {
		results_per_page = parseInt(perPageInput.value);
		first_page();
	});
	
	document.getElementById("search_bar").addEventListener('input', search_filter);
	
	document.getElementsByClassName("page-next-container")[0].addEventListener("click", next_page);
	document.getElementsByClassName("page-prev-container")[0].addEventListener("click", prev_page);
	document.getElementsByClassName("page-first-container")[0].addEventListener("click", first_page);
	document.getElementsByClassName("page-last-container")[0].addEventListener("click", last_page);
	
	document.getElementsByClassName("sort-rating")[0].addEventListener("click", sort_rating);
	document.getElementsByClassName("sort-plays")[0].addEventListener("click", sort_plays);
	document.getElementsByClassName("sort-time")[0].addEventListener("click", sort_time);
	document.getElementsByClassName("sort-uploaded")[0].addEventListener("click", sort_uploaded);
	
	init_common();
	
	sort_uploaded(); // newest maps first
	search_filter();
}

function ready(fn) {
  if (document.readyState !== 'loading') {
	fn();
	return;
  }
  document.addEventListener('DOMContentLoaded', fn);
}

ready(setup);