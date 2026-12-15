import certifi, csv, http.client, io, json, os, re, socket, ssl
import urllib.error, urllib.request
from lxml import html

# Usage:
# 1) Add new maps to mapcycle.txt
# 2) open img_new folder and downscale the images:
#    magick mogrify -resize 256x -quality 80 -path output *.jpg
# 3) copy to img/
#
# Authors, categories, porters and missing links come from the porting spreadsheet, which is downloaded every run.
# pool.json is optional. Without it, maps keep the links they have in docs/mapdb.json.

SHEET_URL = "https://docs.google.com/spreadsheets/d/1UAEJQot_KHDnJj9jK1TRHbcBom1iwJ66A0-c-2RXKyw/export?format=csv&gid=%s"
SHEET_TAB_SCMAPDB = "0" # "SCMapDB" tab
SHEET_TAB_OTHER = "123002610" # "Not on SCMapDB" tab

# Python on Windows can reject valid certificates because of expired ones in the system store
SSL_CONTEXT = ssl.create_default_context(cafile=certifi.where())

def read_url_safe(url):
	try:
		f = urllib.request.urlopen(url, timeout=60, context=SSL_CONTEXT)
		data = f.read()
		f.close()
		return data
	except urllib.error.URLError as e:
		reason = e.reason if hasattr(e, 'reason') else '???'
		print("Failed to open url due to %s" % reason)
	except http.client.IncompleteRead as e:
		print("Failed to open url due to IncompleteRead")
	except socket.timeout as e:
		print("Failed to open url due to timeout")

def download_map_image(mapname, checkpath, outpath):
	if os.path.exists(checkpath) or os.path.exists(outpath):
		return
	
	print("Download map image for %s" % mapname)
	
	domain_name = 'http://scmapdb.wikidot.com'
	page_contents = ''
	try:
		page_contents = read_url_safe("%s/map:%s" % (domain_name, mapname))
	except urllib.error.HTTPError as e:
		print(e)
		return []
	
	if not page_contents:
		return
	
	dom = html.fromstring(page_contents)
	links = dom.cssselect('#page-content div.dl a')
	
	# download the thumbnail
	thumb = dom.cssselect(".gallery-box .gallery-item img")
	
	if len(thumb) == 0:
		print("Page has no images: %s" % mapname)
	else:
		thumb = thumb[0]
		file_contents = ''
		try:
			file_contents = read_url_safe(thumb.attrib['src'])
		except urllib.error.HTTPError as e:
			print(e)
			return []
		
		if not file_contents:
			return
			
		if not os.path.exists(os.path.dirname(outpath)):
			os.makedirs(os.path.dirname(outpath))
			
		c = open(outpath, 'wb')
		c.write(file_contents)
		c.close()

# splits a spreadsheet cell that can have multiple names
def split_names(cell):
	return [" ".join(x.split()) for x in re.split(r"[,\n]", cell) if x.strip()]

def load_sheet_tab(gid, bsp_col, porter_col, link_col):
	with urllib.request.urlopen(SHEET_URL % gid, timeout=60, context=SSL_CONTEXT) as f:
		text = f.read().decode("utf-8")
	
	rows = []
	for row in csv.DictReader(io.StringIO(text, newline="")):
		rows.append({
			# some cells list multiple maps
			"bsps": [x for x in re.split(r"[\s,]+", row[bsp_col].lower()) if x],
			"category": " ".join(row["Category"].split()),
			"authors": split_names(row["Original Author"]),
			"porters": split_names(row[porter_col]),
			"link": row[link_col].strip() if link_col else ""
		})
	
	if not rows:
		raise Exception("Spreadsheet tab %s is empty" % gid)
	return rows

# Map name without the parts that change when a port is updated (map_hl_1 -> map_hla_1, map_rb -> map_rb_v2)
def base_name(mapname):
	parts = re.split(r"[_-]", mapname.lower())
	return "_".join([x for x in parts if not re.fullmatch(r"hl|hla|hlb|r|rb|v\d+", x)])

# Finds the value for a map in a dictionary keyed by map name. The exact name is tried first,
# then other versions of the map, unless more than one map matches.
def find_by_name(names, mapname):
	if mapname.lower() in names:
		return names[mapname.lower()]
	
	matches = [x for x in names if base_name(x) == base_name(mapname)]
	return names[matches[0]] if len(matches) == 1 else None

# Finds the spreadsheet rows for a map series. There can be more than one, if maps were merged.
def find_sheet_rows(maps, link):
	rows = find_by_name(sheet_bsps, maps[0])
	if not rows and link in sheet_links:
		rows = [sheet_links[link]]
	if not rows:
		for bsp in maps[1:]:
			rows = rows or sheet_bsps.get(bsp.lower())
	return rows or []

def find_link(maps):
	mapname = maps[0]
	bsp = mapname + ".bsp"
	
	if mapname in manual_links:
		return manual_links[mapname]
	
	if mapname in bsp_links:
		refs = bsp_links[mapname]
		if len(refs) == 1:
			return refs[0]
		print("%s matches multiple maps in bsp_links.json! %s" % (mapname, refs))
	
	if bsp in maps_dir:
		refs = maps_dir[bsp]["refs"]
		if len(refs) == 1:
			return refs[0][1:] # skip first dash
		print("%s matches multiple maps in pool.json! %s" % (bsp, refs))
	
	if not maps_dir and old_links.get(mapname):
		return old_links[mapname]
	
	for row in find_sheet_rows(maps, ""):
		if row["link"]:
			return row["link"]
	
	# links for older versions of the map
	link = find_by_name(manual_links, mapname)
	if link:
		return link
	
	if bsp not in ignore_missing and not os.path.exists(os.path.join("docs", "img", mapname + ".jpg")):
		print("No link found for '%s'" % bsp)
	
	return ""

def unique(values):
	return list(dict.fromkeys([x for x in values if x]))

maps_dir = {}
bsp_links = {}
old_links = {}
mapcycle = []
manual_links = {}
ignore_missing = set({})

# copy latest from scmapdb script
if os.path.exists("pool.json"):
	with open('pool.json') as f:
		maps_dir = {key.lower(): value for key, value in json.loads(f.read())["maps"].items()}
else:
	print("pool.json not found. Keeping the links in docs/mapdb.json.")
	with open("docs/mapdb.json") as f:
		old_links = {item["maps"][0]: item["link"] for item in json.loads(f.read())}
	
# generate this with 'scmapdb.py dump_links'
if os.path.exists("bsp_links.json"):
	with open('bsp_links.json') as f:
		bsp_links = json.loads(f.read())
	
with open("mapcycle.txt") as f:
	mapcycle = f.read().splitlines()
	
with open("manual_links.txt") as f:
	lines = f.read().splitlines()
	for line in lines:
		parts = line.split("=")
		manual_links[parts[0].strip()] = parts[1].strip()
		
with open("ignore_missing_links.txt") as f:
	lines = f.read().splitlines()
	for line in lines:
		ignore_missing.add(line.strip() + ".bsp")

print("Downloading spreadsheet")
sheet = load_sheet_tab(SHEET_TAB_SCMAPDB, "BSP Name", "Porters", "SCMapDB Referral")
sheet += load_sheet_tab(SHEET_TAB_OTHER, "BSP", "Porter", None)

sheet_bsps = {} # map name -> rows
sheet_links = {} # scmapdb link -> row
for row in sheet:
	for bsp in row["bsps"]:
		sheet_bsps.setdefault(bsp, []).append(row)
	if row["link"]:
		sheet_links[row["link"]] = row

mapdb = []
for line in mapcycle:
	maps = line.split()
	if not maps or maps[0].startswith("//"):
		continue # ignore comments
	
	link = find_link(maps)
	rows = find_sheet_rows(maps, link)
	if not rows:
		print("Not in the spreadsheet: '%s'" % maps[0])
	
	mapdb.append({
		"maps": maps,
		"link": link,
		"category": ", ".join(unique([row["category"] for row in rows])),
		"authors": ", ".join(unique([x for row in rows for x in row["authors"]])),
		"porters": ", ".join(unique([x for row in rows for x in row["porters"]]))
	})

for item in mapdb:
	if not item["link"]:
		continue
	img_name = item["maps"][0] + ".jpg"
	download_map_image(item["link"], os.path.join("docs", "img", img_name), os.path.join("img_new", img_name))

with open("docs/mapdb.json", 'w') as outfile:
	json.dump(mapdb, outfile)
