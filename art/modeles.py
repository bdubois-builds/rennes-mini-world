"""Build the directional vehicle atlases with the sibling sprites.cpp renderer.
Run: c++ -O3 -std=c++17 sprites.cpp -o sprites && python modeles.py ./sprites
"""
from pathlib import Path
import math, sys, subprocess, json
import numpy as np
from PIL import Image, ImageColor
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'dist/vehicules'
faces=[]
def face(points,color,finish=0):
    rgb=ImageColor.getrgb(color); head=' '.join(map(str,(*rgb,finish)))+' '
    for i in range(1,len(points)-1):
        faces.append(head+' '.join(f'{x:.5f}' for p in (points[0],points[i],points[i+1]) for x in p))
def loft(rings,color,finish=0):
    face(rings[0],color,finish);face(rings[-1],color,finish)
    for a,b in zip(rings,rings[1:]):
        for i in range(len(a)):
            j=(i+1)%len(a);face([a[i],a[j],b[j],b[i]],color,finish)
def box(x,y,z,l,w,h,color,finish=0):
    loft([[(x+i*l/2,y+j*w/2,Z) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]] for Z in [z,z+h]],color,finish)
def rod(p,q,r,color,sides=8,finish=0):
    p,q=np.asarray(p),np.asarray(q);axis=q-p;axis=axis/np.linalg.norm(axis)
    u=np.cross(axis,[0,0,1] if abs(axis[2])<.85 else [1,0,0]);u/=np.linalg.norm(u);v=np.cross(axis,u)
    ring=[r*(u*math.cos(2*math.pi*i/sides)+v*math.sin(2*math.pi*i/sides)) for i in range(sides)]
    loft([[c+d for d in ring] for c in [p,q]],color,finish)
def sections(rows,color,finish=0): # x, half-width, bottom, shoulder height, roof height
    rings=[]
    for x,w,b,s,t in rows:
        rings.append([(x,-w*.86,b),(x,w*.86,b),(x,w,s),(x,.82*w,t),(x,-.82*w,t),(x,-w,s)])
    loft(rings,color,finish)
def ovalbody(rows,color,finish=0,n=16):
    loft([[(x,w*math.cos(2*math.pi*j/n),center+h*math.sin(2*math.pi*j/n)) for j in range(n)] for x,w,center,h in rows],color,finish)
def car(kind,paint):
    van=kind=='fourgon'; estate=kind=='break'; retro=kind=='citadine'
    L=5.05 if van else 4.7 if estate else 3.73 if retro else 4.4;w=.98 if van else .88
    rear=-L*.48;front=L*.48
    box(0,0,.27,L*.90,w*1.74,.25,'#333536')
    sections([(rear-.05,w*.84,.45,.72,.83),(rear+.18,w,.34,.86,.98),(-.6,w,.34,.88,1.01),(.62,w,.34,.90,1.01),(front-.22,w*.97,.37,.81,.89),(front,w*.84,.45,.72,.82)],paint,1)
    low=rear+.16 if van or estate else rear+.40; high=rear+.25 if van else rear+.45 if estate else rear+.84
    crown=2.03 if van else 1.55 if retro or estate else 1.43
    sections([(low,w*.91,.91,.95,1.01),(high,w*.91,.91,crown-.08,crown),(.50,w*.86,.94,crown-.08,crown),(.99,w*.90,.94,.99,1.03)],'#47616b',2)
    sections([(high+.02,w*.81,crown-.065,crown-.035,crown+.01),((high+.5)/2,w*.86,crown-.04,crown+.015,crown+.045),(.49,w*.79,crown-.065,crown-.03,crown)],'#ebe4d6' if retro else paint,1)
    for sign in [-1,1]:
        y=sign*w
        for x in [rear+.53,front-.60]:
            rod((x,y*.86,.37),(x,y*1.05,.37),.35,'#242829',16)
            rod((x,y*1.05,.37),(x,y*1.065,.37),.215,'#abb0a9',14,1)
            rod((x,y*1.066,.37),(x,y*1.075,.37),.119,'#515657',10)
        rod((low,y*.94,.98),(.99,y*.92,.98),.024,'#d7d3bb',6,1)
        for x in [high+.10,-.14]:
            rod((x,y*.915,.99),(x+.03,y*.757,crown-.045),.045,paint,6)
        rod((.97,y*.91,1.01),(.50,y*.72,crown-.01),.052,paint,6)
        box(.48,y*1.05,1.0,.20,.16,.09,paint,1)
        for x in [-.66,.30]:
            box(x,y*.999,.84,.155,.024,.035,'#c4c2b2',1)
        box(front-.03,y*.65,.69,.13,.32,.11,'#fff0ca',1)
        box(rear+.02,y*.74,.72,.1,.20,.16,'#ba412e')
        if van:
            face([(low+.02,y*.923,1.02),(-.38,y*.923,1.02),(-.38,y*.765,crown-.11),(high+.045,y*.765,crown-.11)],paint,1)
        if estate:
            rod((high+.21,y*.61,crown+.11),(.19,y*.61,crown+.11),.035,'#535c5a')
    box(front-.005,0,.55,.06,.63,.13,'#384042')
    box(front+.025,0,.55,.03,.35,.08,'#e8e0c6')
    # Raked windscreen with a pale sky reflection; bonnet shut lines follow the taper.
    def screen(x,y):
        z=crown+(1.03-crown)*(x-.50)/.49
        return (x,y,z+.012)
    face([screen(.54,-.69),screen(.54,.69),screen(.952,.69),screen(.952,-.69)],'#617f88',2)
    face([screen(.555,-.60),screen(.555,-.24),screen(.936,.05),screen(.936,-.14)],'#87a5a8',2)
    rod(screen(.922,-.50),screen(.902,-.04),.012,'#424d50')
    rod(screen(.92,.04),screen(.901,.50),.012,'#424d50')
    for side in [-1,1]:
        rod((1.06,side*.62,1.006),(front-.28,side*.64,.914),.012,'#68675a')
    if van:
        for x in [-1.4,-.9,-.43]:box(x,0,crown+.032,.045,1.17,.032,'#c7c0ab')
    if retro:box(-.25,0,crown+.055,.46,.68,.018,'#786a58')
def boat(kind):
    barge=kind=='peniche';sport=kind=='canot';L=13 if barge else 6.7 if sport else 8.6;B=1.53 if barge else 1.28 if sport else 1.43
    hull=[(-.5,.63),(-.43,.93),(-.30,1),(.14,1),(.31,.90),(.42,.66),(.49,.28),(.51,.035)]
    def deck(z,scale=1):
        return [(L*x,B*y*scale,z) for x,y in hull]+[(L*x,-B*y*scale,z) for x,y in reversed(hull)]
    color='#385568' if barge else '#974d2e' if sport else '#266a6d'
    loft([deck(-.13,.69),deck(.05,.84),deck(.53),deck(.59)],color,1)
    loft([deck(.51,1.009),deck(.58,1.009)],'#f3e3ba')
    face(deck(.60),'#b48451' if sport else '#c9ab7a',1)
    for y in np.arange(-B*.75,B*.77,.19):
        rod((-L*.415,y,.608),(L*(.37-.10*abs(y/B)),y,.608),.012,'#806446',5)
    if sport:
        for x in [-1.55,.35]:
            box(x,0,.61,1.18,1.79,.08,'#5b392d');box(x-.40,0,.68,.27,1.64,.28,'#d9b68b')
            rod((x+.51,-.87,.72),(x+.41,-.78,1.07),.025,'#ddd8c0')
            face([(x+.48,-.84,.70),(x+.48,.84,.70),(x+.35,.73,1.05),(x+.35,-.73,1.05)],'#779999',2)
    else:
        cabins=[(-1.3,4.7,.90),(2.6,1.6,1.55)] if barge else [(-.35,3.5,1.25)]
        for x,l,h in cabins:
            w=B*1.53;box(x,0,.61,l,w,h,'#ece4c8')
            count=max(2,round(l/.75))
            for side in [-1,1]:
                for i in range(count):
                    wx=x-l*.5+l*(i+.5)/count
                    box(wx,side*(w/2+.012),.61+h*.33,l/count*.66,.028,h*.47,'#365b66',2)
            box(x+l/2+.02,0,.62+h*.36,.03,w*.74,h*.42,'#49717a',2)
            box(x,0,.61+h,l+.21,w+.18,.13,'#859d96' if barge else '#e9e1c9',1)
            box(x-.07,0,.76+h,.59,.48,.07,'#637c80',1)
            if barge and l>3:
                for ix in range(3):
                    hx=x-1.48+ix*1.47;box(hx,0,.76+h,1.01,1.22,.08,'#4a6266',1)
                    for hy in [-.32,.0,.32]:box(hx,hy,.85+h,.94,.022,.015,'#b5b6a6')
            else:
                rod((x+l*.24,-.32,.77+h),(x+l*.24,-.32,h+1.08),.08,'#5a6461')
                box(x-l*.23,0,.77+h,.65,.65,.075,'#dbc399',1)
        for yy in [-1,1]:
            for xx in [-L*.4,L*.34]:
                rod((xx,B*.56*yy,.61),(xx,B*.56*yy,.84),.053,'#4c514a')
                rod((xx-.10,B*.56*yy,.84),(xx+.1,B*.56*yy,.84),.045,'#495355')
        for side in [-1,1]:
            for x in [-.41*L,-.28*L,.23*L,.35*L]:
                y=side*B*(.84 if x>.3*L else .91)
                rod((x,y,.6),(x,y,1.10),.026,'#e2d9bd')
            for x1,x2 in [(-.41,-.28),(.23,.35)]:
                rod((x1*L,side*B*.91,1.09),(x2*L,side*B*(.84 if x2>.3 else .91),1.09),.03,'#d7d2b9')
            for x in [-.31*L,.11*L]:
                rod((x,side*B*.98,.34),(x+.04,side*B*1.04,.62),.11,'#3b4846',10)
    if not sport:
        for cx in [-L*.34,L*.31]:
            cy=.48
            angles=np.linspace(0,2*math.pi,17)
            for k,(a,b) in enumerate(zip(angles,angles[1:])):
                rod((cx+.24*math.cos(a),cy+.24*math.sin(a),.67),(cx+.24*math.cos(b),cy+.24*math.sin(b),.67),.062,'#d97b46' if k%4<3 else '#f4e3bf',6)
    rod((-.40*L,0,.65),(-.40*L-.07,0,1.48),.028,'#755739')
    for i,col in enumerate(['#365982','#e9ddbe','#b45640']):
        x=-.4*L-.07-i*.15;face([(x,0,1.48),(x-.15,.025,1.48),(x-.15,.05,1.20),(x,0,1.2)],col)
def aircraft(kind):
    twin=kind=='bimoteur';L=15.8 if twin else 8.7;span=18 if twin else 10.4
    c='#f0e6c9' if twin else '#c99043'
    rows=[(-.50,.06,.86,.08),(-.42,.26,.82,.29),(-.17,.82,.76,.72),(.15,.87,.78,.86),(.31,.73,.75,.73),(.43,.55,.56,.47),(.49,.17,.55,.18)]
    f=1 if twin else .75
    ovalbody([(x*L,w*f,h*f,r*f) for x,w,h,r in rows],c,1,20)
    def wing(side,root,tip,xroot,xtip,chord,endchord,z,shade):
        rings=[]
        for fraction,cd in [(0,chord),(.72,chord*.77+endchord*.23),(.96,endchord),(1,endchord*.56)]:
            x=xroot+(xtip-xroot)*fraction;y=side*(root+(tip-root)*fraction);h=z+.24*fraction
            rings.append([(x+cd*.47,y,h),(x+cd*.18,y,h+.13),(x-cd*.50,y,h+.045),(x-cd*.55,y,h-.045),(x+cd*.23,y,h-.08)])
        loft(rings,shade,1)
    for side in [-1,1]:
        wing(side,.42,span/2,.1,-.45 if twin else -.30,L*.16,L*.075,1.39*f,c)
        wing(side,.08,span*.19,-L*.39,-L*.43,L*.079,L*.041,.97*f,'#ad553c' if twin else '#c08b42')
        # Flight-deck glazing, longitudinal cheatline and separated cabin windows.
        y=side*.846*f
        face([(L*.10,y,.7*f),(L*.29,side*.75*f,.71*f),(L*.29,side*.65*f,1.19*f),(L*.18,side*.75*f,1.42*f),(L*.10,side*.77*f,1.44*f)],'#334f62',2)
        for i in range(6 if twin else 2):
            x=L*(-.18+i*.046);w=.22 if twin else .25
            box(x,side*(.825 if twin else .80)*f,.84*f,w,.044,.25*f,'#395b6c',2)
        face([(-.41*L,side*.27*f,.64*f),(.27*L,side*.83*f,.62*f),(.29*L,side*.81*f,.70*f),(-.42*L,side*.26*f,.77*f)],'#406979' if twin else '#843e30')
        wing(side,span*.46,span*.50,-.42,-.47,L*.085,L*.065,1.60*f,'#b44d3b')
        if not twin:
            rod((0,side*.51,.29),(0,side*span*.32,1.47),.055,'#8b7955')
    # Conformal glazing follows the actual elliptic fuselage, with a central mullion.
    profile=np.array(rows)
    def skin(u,t):
        w,center,h=(np.interp(u,profile[:,0],profile[:,j])*f for j in (1,2,3))
        return (u*L,(w+.018)*math.sin(t),center+(h+.018)*math.cos(t))
    for side in [-1,1]:
        for t0,t1 in [(.045,.32),(.32,.62),(.62,.91),(.91,1.17)]:
            face([skin(.226,t0*side),skin(.226,t1*side),skin(.333,t1*side),skin(.333,t0*side)],'#365766',2)
        face([skin(.242,.25*side),skin(.242,.34*side),skin(.306,.48*side),skin(.306,.42*side)],'#87a9ae',2)
        for j in range(6 if twin else 2):
            u=-.19+j*.049;face([skin(u,side*.97),skin(u+.027,side*.97),skin(u+.028,side*1.34),skin(u,side*1.34)],'#345565',2)
        for fraction in [.57,.63,.88]:
            yy=side*span*fraction/2
            box(-.30,yy,1.39*f+.24*fraction+.09,.60*L*.16,.055,.015,'#a29e87')
        for stripe,shade in [(0,'#a34a36'),(1,'#e6dbb9')]:
            yy=side*span*(.82+stripe*.035)/2
            box(-.30,yy,1.39*f+.24*.83+.1,L*.095,span*.014,.023,shade)
    fin=[(-.48*L,0,.86*f),(-.475*L,0,2.95*f),(-.42*L,0,3.13*f),(-.30*L,0,1.01*f)]
    loft([[(x,side*.07,z) for x,y,z in fin] for side in [-1,1]],'#335c71' if twin else '#ac5038',1)
    for y in ([-3.05,3.05] if twin else [0]):
        engineX=1.12 if twin else L*.45
        body=[[(engineX+x,y+w*math.cos(2*math.pi*i/16),.93*f+w*math.sin(2*math.pi*i/16)) for i in range(16)] for x,w in [(-1.3,.23),(-.32,.46),(.63,.43),(.84,.23)]]
        loft(body,'#5c7d86' if twin else '#b15439',1)
        x=engineX+.90
        for i in range(3):
            an=2*math.pi*i/3+.35;dy,dz=math.cos(an),math.sin(an);size=1.18 if twin else .92
            rod((x,y+dy*.15,.93*f+dz*.15),(x,y+dy*size,.93*f+dz*size),.052,'#534e43')
            rod((x,y+dy*size*.84,.93*f+dz*size*.84),(x,y+dy*size,.93*f+dz*size),.051,'#e0b662')
        rod((x-.10,y,.93*f),(x+.21,y,.93*f),.155,'#c6bfa6',10,1)
models=[('citadine','car',6.2,'#b54f3e'),('berline','car',6.4,'#42707c'),('break','car',6.7,'#72918a'),('fourgon','car',7.1,'#dfd5b9'),('berline-or','car',6.4,'#cd9e57'),('canot','boat',9.6,''),('vedette','boat',11.7,''),('peniche','boat',16.5,''),('monomoteur','plane',13.8,''),('bimoteur','plane',22.5,'')]
def main():
    OUT.mkdir(exist_ok=True);renderer=str(Path(sys.argv[1]).resolve());N=48;size=160
    summary=[]
    for name,kind,span,color in models:
        faces.clear()
        if kind=='car':car(name,color)
        elif kind=='boat':boat(name)
        else:aircraft(name)
        raw=subprocess.check_output([renderer,str(size*2),str(N),str(span)],input=('\n'.join(faces)+'\n').encode())
        frames=np.frombuffer(raw,np.uint8).reshape(N,size*2,size*2,4)
        sheet=Image.new('RGBA',(size*8,size*6))
        for i,arr in enumerate(frames):
            im=Image.fromarray(arr).resize((size,size),Image.Resampling.LANCZOS)
            sheet.paste(im,((i%8)*size,(i//8)*size))
        sheet.save(OUT/(name+'.webp'),lossless=True,method=4)
        summary.append(dict(name=name,kind=kind,span=span))
    (OUT/'modeles.js').write_text('window.rennesModeles='+json.dumps(summary)+';')
if __name__=='__main__':main()
