// Offline orthographic rasterizer. Vertices are in metres (bow/bonnet faces +X).
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
struct V {double x,y,z;};
struct Face {std::array<V,3> p; int col[3],finish;};
int main(int argc,char**argv){
 if(argc!=4)return 2;
 int size=std::atoi(argv[1]), frames=std::atoi(argv[2]);double span=std::atof(argv[3]), scale=size/span;
 std::vector<Face> fs; Face f;
 while(std::scanf("%d%d%d%d",&f.col[0],&f.col[1],&f.col[2],&f.finish)==4){
  for(auto &p:f.p)if(std::scanf("%lf%lf%lf",&p.x,&p.y,&p.z)!=3)return 2;
  fs.push_back(f);
 }
 constexpr double tilt=.70710678118;
 for(int frame=0;frame<frames;frame++){
  double a=2*M_PI*frame/frames,c=cos(a),s=sin(a);
  std::vector<unsigned char> rgba(size*size*4);std::vector<float> depth(size*size,-1e8);
  for(auto &face:fs){
   V q[3],w[3];
   for(int i=0;i<3;i++){V v=face.p[i];w[i]={c*v.x-s*v.y,s*v.x+c*v.y,v.z};
    q[i]={size*.5+scale*w[i].x,size*.54+scale*tilt*(w[i].y-v.z),tilt*(w[i].y+v.z)};}
   V b={w[1].x-w[0].x,w[1].y-w[0].y,w[1].z-w[0].z},d={w[2].x-w[0].x,w[2].y-w[0].y,w[2].z-w[0].z};
   V n={b.y*d.z-b.z*d.y,b.z*d.x-b.x*d.z,b.x*d.y-b.y*d.x};
   double norm=sqrt(n.x*n.x+n.y*n.y+n.z*n.z);if(norm<1e-10)continue;
   double flip=n.y+n.z<0?-1.:1.;n={flip*n.x/norm,flip*n.y/norm,flip*n.z/norm};
   double light=.60+.40*std::max(0.,-.45*n.x-.29*n.y+.84*n.z)+.11*std::max(0.,n.z);
   double shine=pow(std::max(0.,-.31*n.x+.26*n.y+.915*n.z),face.finish==2?8:19)*(face.finish==2?47:face.finish?29:3);
   auto edge=[](V a,V b,double x,double y){return (b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x);};
   double area=edge(q[0],q[1],q[2].x,q[2].y);if(fabs(area)<1e-8)continue;
   int rgb[3];for(int k=0;k<3;k++)rgb[k]=std::clamp(int(face.col[k]*light+shine+(k==0?3:0)),0,255);
   int x0=std::max(0,int(floor(std::min({q[0].x,q[1].x,q[2].x})))),x1=std::min(size-1,int(ceil(std::max({q[0].x,q[1].x,q[2].x}))));
   int y0=std::max(0,int(floor(std::min({q[0].y,q[1].y,q[2].y})))),y1=std::min(size-1,int(ceil(std::max({q[0].y,q[1].y,q[2].y}))));
   for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){
    double u=edge(q[1],q[2],x+.5,y+.5)/area,v=edge(q[2],q[0],x+.5,y+.5)/area,h=1-u-v;
    if(std::min({u,v,h})< -1e-8)continue;
    double z=u*q[0].z+v*q[1].z+h*q[2].z;int j=y*size+x;if(z<depth[j])continue;depth[j]=z;
    for(int k=0;k<3;k++)rgba[4*j+k]=rgb[k];rgba[4*j+3]=255;
   }
  }
  fwrite(rgba.data(),1,rgba.size(),stdout);
 }
}
