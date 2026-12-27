import json,struct,numpy as np
def lade(path):
    d=open(path,'rb').read()
    l=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+l])
    off=20+l; bl=struct.unpack('<I',d[off:off+4])[0]; bin_=d[off+8:off+8+bl]
    def acc(i):
        a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
        n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        dt={5126:np.float32,5125:np.uint32,5123:np.uint16,5121:np.uint8}[a['componentType']]
        o=bv.get('byteOffset',0)+a.get('byteOffset',0)
        arr=np.frombuffer(bin_,dtype=dt,count=a['count']*n,offset=o)
        return arr.reshape(-1,n) if n>1 else arr
    teile={}
    for nd in j['nodes']:
        if 'mesh' not in nd: continue
        t=np.array(nd.get('translation',[0,0,0]))
        V=[];F=[];k=0
        for p in j['meshes'][nd['mesh']]['primitives']:
            v=acc(p['attributes']['POSITION']).astype(float)+t
            f=acc(p['indices']).reshape(-1,3).astype(int)+k
            V.append(v);F.append(f);k+=len(v)
        V=np.vstack(V); F=np.vstack(F)
        # GLB Y-oben -> Sculta Z-oben: (X,Y,Z)->(X,-Z,Y)
        S=np.stack([V[:,0],-V[:,2],V[:,1]],1)
        teile[nd['name']]=(S,F)
    return teile
