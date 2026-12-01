"""Build lightweight map overrides from Natural Earth's India POV (public domain).

Usage: python scripts/update-india-boundary.py /path/to/ne_10m_admin_0_countries_ind.zip
Build dependencies: pyshp, shapely; Node is used only to decode bundled TopoJSON.
The output is static GeoJSON consumed by both map views and hit testing.
"""
import io, json, pathlib, subprocess, sys, zipfile
import shapefile
from shapely.geometry import shape, mapping, Point, Polygon, MultiPolygon
from shapely.geometry.polygon import orient
from shapely import make_valid

root=pathlib.Path(__file__).resolve().parents[1]
archive=zipfile.ZipFile(sys.argv[1])
read=lambda ext: io.BytesIO(archive.read(next(n for n in archive.namelist() if n.endswith(ext))))
reader=shapefile.Reader(shp=read('.shp'),shx=read('.shx'),dbf=read('.dbf'),encoding='utf-8')
record=next(r for r in reader.shapeRecords() if r.record.as_dict().get('ADM0_A3')=='IND')
raw_india=make_valid(shape(record.shape.__geo_interface__))
india=MultiPolygon([p.simplify(.015 if p.area>.1 else .00005,preserve_topology=True) for p in raw_india.geoms])
assert india.is_valid
samples={'Muzaffarabad':(73.47,34.37),'Gilgit':(74.30,35.92),'Skardu':(75.63,35.30),'Aksai Chin':(79.0,35.0),'Shaksgam':(76.2,36.0),'Delhi':(77.21,28.61),'Andaman':(92.734,11.668),'Lakshadweep':(72.636,10.563)}
for name,point in samples.items():
 assert india.covers(Point(point)),f'India boundary does not contain {name}'

def polygons(g):
 if g.geom_type=='Polygon':return [g]
 if g.geom_type in ('MultiPolygon','GeometryCollection'):return [p for child in g.geoms for p in polygons(child)]
 return []
def encoded(g):
 parts=[orient(p,sign=-1) for p in polygons(g) if p.area>1e-9]
 if not parts:return None
 return mapping(parts[0] if len(parts)==1 else MultiPolygon(parts))

output={}
for quality,filename in [('high','world.json'),('low','world-low.json')]:
 script="const t=require('./apps/web/assets/topojson.min.js');const w=require('./apps/web/assets/"+filename+"');process.stdout.write(JSON.stringify(t.feature(w,w.objects.countries).features))"
 features=json.loads(subprocess.check_output(['node','-e',script],cwd=root))
 patch={'India':encoded(india)}
 for feature in features:
  name=feature['properties']['name']
  if name=='India':continue
  if name=='Siachen Glacier':
   patch[name]=None
   continue
  original=make_valid(shape(feature['geometry']))
  # Subtract from adjacent polygons too, so colors, outlines and hit tests agree.
  if original.intersection(india).area>1e-8:
   corrected=original.difference(india)
   patch[name]=encoded(corrected)
 for name in ['Pakistan','China']:
  assert name in patch
  corrected=shape(patch[name])
  assert corrected.intersection(india).area<1e-8
 output[quality]=patch
 print(quality, 'adjusted:', ', '.join(patch))
asset=root/'apps/web/assets/india-boundary.json'
asset.write_text(json.dumps(output,separators=(',',':')))
print('Wrote',asset.stat().st_size,'bytes; all representative points verified.')
