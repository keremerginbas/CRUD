import json,glob,math,numpy as np,shapely
from shapely.geometry import shape
def tx(lon,z):return (lon+180)/360*2**z
def ty(lat,z):
    r=math.radians(lat);return (1-math.log(math.tan(r)+1/math.cos(r))/math.pi)/2*2**z
def lon(x,z):return x/2**z*360-180
def lat(y,z):return np.degrees(np.arctan(np.sinh(np.pi*(1-2*y/2**z))))
S=set();Z=16
for f in sorted(glob.glob('data/mahalle/*.json')):
    if 'index' in f:continue
    for ad,ic,bb,co in json.load(open(f)):
        g=shape({'type':'MultiPolygon','coordinates':co})
        if not g.is_valid:g=g.buffer(0)
        shapely.prepare(g)
        x0,x1=int(tx(bb[0],Z)),int(tx(bb[2],Z));y0,y1=int(ty(bb[3],Z)),int(ty(bb[1],Z))
        xs,ys=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1));xs=xs.ravel();ys=ys.ravel()
        bx=shapely.box(lon(xs,Z),lat(ys+1,Z),lon(xs+1,Z),lat(ys,Z))
        m=shapely.intersects(g,bx)
        S.update(zip(xs[m].tolist(),ys[m].tolist()))
    print(f,len(S),flush=True)
done=set(open('analiz/pt_done.txt').read().split())
todo=[]
for z in (14,15,16):
    for x,y in sorted(set((x>>(16-z),y>>(16-z)) for x,y in S)):
        if '%d/%d/%d'%(z,x,y) not in done: todo.append((z,x,y))
json.dump(todo,open('analiz/pt_todo_tr.json','w'))
print('z16 tr',len(S),'kalan',len(todo))
