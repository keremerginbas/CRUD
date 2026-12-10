import json,math,os,collections
from shapely.geometry import Polygon,mapping
H=json.load(open('../araclar/mahalle_ham.json'))
R=6378137
def ll(x,y): return (round(math.degrees(x/R),5),round(math.degrees(2*math.atan(math.exp(y/R))-math.pi/2),5))
per=collections.defaultdict(list)
for mid,m in H['mah'].items():
    ic=H['ilce'].get(m['ilce_id']) or {}
    il=ic.get('il_id')
    if not il: continue
    p=Polygon(m['o'],m['h'])
    if not p.is_valid: p=p.buffer(0)
    p=p.simplify(8,preserve_topology=True)
    geoms=[p] if p.geom_type=='Polygon' else list(getattr(p,'geoms',[]))
    rings=[]
    for g in geoms:
        if g.geom_type!='Polygon' or g.is_empty: continue
        rings.append([[ll(*c) for c in g.exterior.coords]]+[[ll(*c) for c in i.coords] for i in g.interiors])
    if not rings: continue
    xs=[c[0] for r in rings for c in r[0]];ys=[c[1] for r in rings for c in r[0]]
    per[il].append([m['ad'],ic.get('ad',''),[round(min(xs),4),round(min(ys),4),round(max(xs),4),round(max(ys),4)],rings])
os.makedirs('data_mahalle',exist_ok=True);idx={}
for il,L in per.items():
    ad=H['il'].get(il,{}).get('ad',il)
    xs=[b[2][0] for b in L]+[b[2][2] for b in L];ys=[b[2][1] for b in L]+[b[2][3] for b in L]
    json.dump(L,open(f'data_mahalle/{il}.json','w'),ensure_ascii=False,separators=(',',':'))
    idx[il]=dict(ad=ad,bbox=[min(xs),min(ys),max(xs),max(ys)],n=len(L))
json.dump(idx,open('data_mahalle/index.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(idx),'il',sum(v['n'] for v in idx.values()),'mahalle', '%.1f MB'%(sum(os.path.getsize('data_mahalle/'+f) for f in os.listdir('data_mahalle'))/1e6))
