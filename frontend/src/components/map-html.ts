// Leaflet + OpenStreetMap (CARTO dark tiles) rendered inside a WebView (native) or iframe (web).
export const MAP_HTML = `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
html,body,#map{margin:0;padding:0;height:100%;width:100%;background:#101010}
.leaflet-control-attribution{background:rgba(16,16,16,.7)!important;color:#777!important;font-size:9px}
.leaflet-control-attribution a{color:#999!important}
.pin{width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:2px solid #101010;box-shadow:0 0 0 2px rgba(255,255,255,.25);display:flex;align-items:center;justify-content:center}
.pin span{transform:rotate(45deg);font:700 8px sans-serif;color:#101010}
.pin.sel{box-shadow:0 0 0 4px #D32F2F}
.cl{border-radius:50%;background:rgba(211,47,47,.85);border:2px solid #fff;color:#fff;font:700 12px sans-serif;display:flex;align-items:center;justify-content:center}
.me{width:16px;height:16px;border-radius:50%;background:#0288D1;border:3px solid #fff;box-shadow:0 0 0 6px rgba(2,136,209,.3)}
</style></head><body><div id="map"></div>
<script>
var map=L.map('map',{zoomControl:false,maxZoom:19}).setView([42.3,12.6],6);
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,maxNativeZoom:16,attribution:'Tiles &copy; Esri, HERE, OpenStreetMap'}).addTo(map);
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,maxNativeZoom:16}).addTo(map);
var layer=L.layerGroup().addTo(map);var me=null;var selId=null;var last=[];var clusters=[];
function send(m){var s=JSON.stringify(m);if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(s)}else{window.parent.postMessage(s,'*')}}
function draw(){layer.clearLayers();clusters.forEach(function(k){var sz=k.count>999?52:k.count>99?44:36;
 var icon=L.divIcon({html:'<div class="cl" style="width:'+sz+'px;height:'+sz+'px">'+(k.count>9999?Math.round(k.count/1000)+'k':k.count)+'</div>',className:'',iconSize:[sz,sz],iconAnchor:[sz/2,sz/2]});
 L.marker([k.lat,k.lng],{icon:icon}).on('click',function(){map.setView([k.lat,k.lng],Math.min(map.getZoom()+2,18))}).addTo(layer);});
 last.forEach(function(c){
 var html='<div class="pin'+(c.id===selId?' sel':'')+'" style="background:'+c.color+'"><span>'+c.short+'</span></div>';
 var icon=L.divIcon({html:html,className:'',iconSize:[30,30],iconAnchor:[15,30]});
 L.marker([c.lat,c.lng],{icon:icon}).on('click',function(){selId=c.id;draw();send({type:'select',id:c.id})}).addTo(layer);});}
window.setMarkers=function(list,cl){last=list;clusters=cl||[];draw();};
function bounds(){var b=map.getBounds();send({type:'bounds',min_lat:b.getSouth(),max_lat:b.getNorth(),min_lng:b.getWest(),max_lng:b.getEast(),zoom:map.getZoom()})}
map.on('moveend',bounds);
window.setSelected=function(id){selId=id;draw();};
window.flyTo=function(lat,lng,z){map.flyTo([lat,lng],z||16);};
window.setMe=function(lat,lng){if(me){me.setLatLng([lat,lng])}else{me=L.marker([lat,lng],{icon:L.divIcon({html:'<div class="me"></div>',className:'',iconSize:[16,16],iconAnchor:[8,8]})}).addTo(map)}map.flyTo([lat,lng],16);};
map.on('click',function(){selId=null;draw();send({type:'deselect'})});
window.addEventListener('message',function(e){try{var m=typeof e.data==='string'?JSON.parse(e.data):e.data;if(!m||!m.cmd)return;
 if(m.cmd==='markers')window.setMarkers(m.data,m.clusters);if(m.cmd==='select')window.setSelected(m.id);if(m.cmd==='fly')window.flyTo(m.lat,m.lng,m.z);if(m.cmd==='me')window.setMe(m.lat,m.lng);}catch(err){}});
send({type:'ready'});bounds();
</script></body></html>`;

export type MapMarker = { id: string; lat: number; lng: number; color: string; short: string };
export type MapCluster = { lat: number; lng: number; count: number };
export type MapBounds = { min_lat: number; max_lat: number; min_lng: number; max_lng: number; zoom: number };
export type MapCommand =
  | { cmd: "markers"; data: MapMarker[]; clusters: MapCluster[] }
  | { cmd: "select"; id: string | null }
  | { cmd: "fly"; lat: number; lng: number; z?: number }
  | { cmd: "me"; lat: number; lng: number };

export type FiberMapHandle = { send: (c: MapCommand) => void };
export type FiberMapProps = {
  markers: MapMarker[];
  clusters: MapCluster[];
  onSelect: (id: string | null) => void;
  onBounds: (b: MapBounds) => void;
};
