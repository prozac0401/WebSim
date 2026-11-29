/* Nordschleife tourist entrance. OSM way 68276584 v1 is the small unnamed
 * building beside the barriers. The adjacent car park is way 123174921 v5.
 * Forecourt limits and parking rows follow LVermGeoRP DOP20. Facade, sidewalk
 * and access furniture are reconstructed from the two gate photographs.
 * © OpenStreetMap contributors (ODbL); © GeoBasis-DE/LVermGeoRP (dl-de/by-2-0). */
(function(root){
  'use strict';
  const footprint=[[6.965523,50.3460773],[6.965579,50.3460199],
    [6.9657408,50.3460841],[6.9656848,50.3461415]];

  function build(track,route,terrainHeight){
    if(track?.id!=='de-20832'||!route?.apronEdges?.right?.length)return null;
    const gate=route.gates.find(g=>g.lane==='middle'),c=Math.cos(gate.angle),s=Math.sin(gate.angle);
    const terrain=(x,y)=>terrainHeight?.(x,y)??gate.z;
    const faces=[],covers=[];
    const local=p=>[(p.x-gate.x)*c+(p.y-gate.y)*s,-(p.x-gate.x)*s+(p.y-gate.y)*c];
    const world=(u,v)=>({x:gate.x+u*c-v*s,y:gate.y+u*s+v*c});
    function ground(u,v,h=0){
      const q=world(u,v);q.z=terrain(q.x,q.y)+h;return q;
    }
    const {origin,offset,scale,metresPerDegree,latitudeRad}=track.projection;
    const xy=footprint.map(([lon,lat])=>({
      x:((lon-origin[0])*metresPerDegree*Math.cos(latitudeRad)-offset.x)*scale,
      y:((origin[1]-lat)*metresPerDegree-offset.y)*scale
    }));
    // Building plan axes follow the four mapped corners rather than the lane tangent.
    const start=xy[2],len=Math.hypot(xy[1].x-start.x,xy[1].y-start.y),
      width=Math.hypot(xy[3].x-start.x,xy[3].y-start.y);
    const dx=(xy[1].x-start.x)/len,dy=(xy[1].y-start.y)/len;
    const bx=(xy[3].x-start.x)/width,by=(xy[3].y-start.y)/width;
    const level=xy.reduce((z,p)=>z+terrain(p.x,p.y)/4,0)+.23;
    function cabin(a,b,h){
      return {x:start.x+a*dx+b*bx,y:start.y+a*dy+b*by,z:level+h};
    }
    const face=(vertices,fill,part,kind='entry-plaza',detail=0)=>{
      faces.push({vertices,fill,kind,plazaPart:part,detail,featureId:'tourist-gate-plaza'});
    };
    function onGround(u,v,z,part,fill,kind){
      face([ground(u[0],v[0],z),ground(u[1],v[1],z),ground(u[2],v[2],z),ground(u[3],v[3],z)],fill,part,kind);
    }
    // Per-station interpolation of the mapped/discernible boundaries of the
    // forecourt, expressed in metres forward and right of the middle barrier.
    const edge=route.apronEdges.right.map(local).sort((a,b)=>a[0]-b[0]);
    function interpolate(line,u){
      let i=0;
      while(i+2<line.length&&u>line[i+1][0])i++;
      const a=line[i],b=line[i+1],t=Math.max(0,Math.min(1,(u-a[0])/(b[0]-a[0])));
      return a[1]+(b[1]-a[1])*t;
    }
    const park=route.parkingApron.map(local);
    const parkFront=park.slice().sort((a,b)=>a[1]-b[1]).slice(0,2).sort((a,b)=>a[0]-b[0]);
    const edgeAt=u=>interpolate(edge,u);
    function ribbon(from,to,lo,hi,fill,part,lift,kind){
      // Small cells drape over the actual rendered terrain, including the
      // slope up towards the public road. Both boundaries can vary independently.
      const n=Math.ceil((to-from)/2);
      for(let i=0;i<n;i++){
        const a=from+(to-from)*i/n,b=from+(to-from)*(i+1)/n;
        const a0=lo(a),a1=hi(a),b0=lo(b),b1=hi(b);
        if(a1<=a0||b1<=b0)continue;
        const steps=Math.ceil(Math.max(a1-a0,b1-b0)/2);
        let l=a0,r=b0;
        for(let j=1;j<=steps;j++){
          const ll=a0+(a1-a0)*j/steps,rr=b0+(b1-b0)*j/steps;
          onGround([a,b,b,a],[l,r,rr,ll],lift,part,fill,kind);l=ll;r=rr;
        }
      }
      if(part==='forecourt'||part==='access-road')covers.push({from,to,lo,hi});
    }
    const frontLimit=[[-58,10],[-50,12],[-44,19],parkFront[0],parkFront[1],
      [16,19.6],[21,17.7],[26,15.3],[31,12.4],[37,7.1]];
    const edgeStart=Math.max(edge[0][0],-58),edgeEnd=Math.min(edge.at(-1)[0],37);
    ribbon(edgeStart,edgeEnd,u=>edgeAt(u)+.42,u=>interpolate(frontLimit,u)+.09,
      '#737574','forecourt',.073,'pit-apron');
    // Access between the two existing mapped parking areas; it joins the
    // turnaround on the L93 side and widens in front of the barrier queue.
    const driveBounds=[[-50,10.2,46],[-46,11.8,59.6],[-42,16,60.5],[-37.0,16.1,53.5]];
    const driveLeft=driveBounds.map(p=>[p[0],p[1]]),driveRight=driveBounds.map(p=>[p[0],p[2]]);
    ribbon(-50,-37,u=>interpolate(driveLeft,u),u=>interpolate(driveRight,u),'#63696b','access-road',.081,'pit-apron');

    const sw0=-38.4,sw1=12;
    const sidewalkLo=u=>u<-35.0?interpolate([[sw0,10.24],[-38.28,9.15],[-37.8,7.65],[-37.0,6.48],[-36,5.86],[-35,edgeAt(-35)+.19]],u):edgeAt(u)+.19;
    const sidewalkHi=u=>interpolate([[sw0,10.45],[-38.28,11.67],[-37.75,13.07],[-36.85,14.14],[-35.5,14.89],
      [-32,15.14],[-7.8,15.23],[7.8,15.30],[10,10.5],[sw1,7.46]],u);
    ribbon(sw0,sw1,sidewalkLo,sidewalkHi,'#85827b','walkway',.183,'road-concrete');
    for(const boundary of [sidewalkLo,sidewalkHi])for(let a=sw0;a<sw1;a+=.5){
      const b=Math.min(sw1,a+.5),v=boundary(a),w=boundary(b);
      face([ground(a,v,.074),ground(b,w,.074),ground(b,w,.185),ground(a,v,.185)],'#a6a39b','curb');
    }
    // Staggered paver joints along the pedestrian side of the curb; short
    // dark seams fade with the other static detail outside the gate area.
    for(let u=-16;u<11;u+=.55){
      const v=sidewalkLo(u)+.10,limit=Math.min(2,sidewalkHi(u)-v-.05);
      for(let row=0;row<limit/.27-1;row++){
        const a=u+(row%2)*.275,y=v+row*.27;
        face([ground(a,y,.188),ground(a+.014,y,.188),ground(a+.014,y+.259,.188),ground(a,y+.259,.188)],
          '#686761','paver-joint','entry-plaza',1);
      }
    }
    function solidBox(point,x0,x1,y0,y1,z0,z1,fill,part,kind,detail=0){
      const p=[point(x0,y0,z1),point(x1,y0,z1),point(x1,y1,z1),point(x0,y1,z1)];
      face(p,fill,part,kind,detail);
      const q=[point(x0,y0,z0),point(x1,y0,z0),point(x1,y1,z0),point(x0,y1,z0)];
      for(let i=0;i<4;i++){const j=(i+1)%4;face([q[i],q[j],p[j],p[i]],fill,part,kind,detail);}
    }
    // The pale metal barrel roof overhangs the walls. Photos show a shallow
    // curved end fascia, grey plinth, red render, gutter and service windows.
    const over=.32,base=.28,eave=3.05,wall='#a13635',shadowWall='#973232';
    solidBox(cabin,over,len-over,over,width-over,-1.1,base,'#92928c','plinth','road-concrete');
    const sides=[[over,over,len-over,over],[len-over,over,len-over,width-over],[len-over,width-over,over,width-over],[over,width-over,over,over]];
    for(const [a,b,x,y] of sides)face([cabin(a,b,base),cabin(x,y,base),cabin(x,y,eave),cabin(a,b,eave)],
      b===y?shadowWall:wall,'facade','pit-building');
    const crest=b=>eave+.48*(1-((b-width/2)/(width/2))**2);
    for(let i=0;i<8;i++){
      const b=width*i/8,y=width*(i+1)/8,h=crest(b),k=crest(y);
      face([cabin(0,b,h+.12),cabin(len,b,h+.12),cabin(len,y,k+.12),cabin(0,y,k+.12)],'#bac1c2','roof','pit-roof');
      for(const a of [0,len])face([cabin(a,b,h),cabin(a,b,h+.12),cabin(a,y,k+.12),cabin(a,y,k)],'#c8caca','fascia','pit-roof');
      for(const a of [over,len-over])face([cabin(a,b,eave-.02),cabin(a,y,eave-.02),cabin(a,y,k),cabin(a,b,h)],a===over?wall:shadowWall,'gable','pit-building');
    }
    for(const y of [0,width])solidBox(cabin,0,len,y-.035,y+.035,eave-.08,eave+.035,'#565c5a','gutter','pit-roof',1);
    const sideWindow=(a,h)=>cabin(a,over-.022,h),endWindow=(v,h)=>cabin(over-.022,v,h);
    function panel(map,l,r,z0,z1,fill,part,bias=0){
      const p=[map(l,z0),map(r,z0),map(r,z1),map(l,z1)];
      for(const q of p){q.x-=bias*(map===sideWindow?bx:dx);q.y-=bias*(map===sideWindow?by:dy);}
      face(p,fill,part,'entry-plaza',part==='glazing'||part==='window-frame'?0:1);
    }
    function windowSet(map,l,r,b,t){
      panel(map,l-.075,r+.075,b-.08,t+.075,'#d3d0c2','window-frame');
      panel(map,l,r,b,t,'#344953','glazing',.009);
      panel(map,l+.04,r-.03,b+.40*(t-b),t-.04,'#556a70','glazing',.013);
      panel(map,(l+r)/2-.027,(l+r)/2+.027,b,t,'#bbbfb8','window-mullion',.018);
      panel(map,l-.11,r+.11,b-.12,b-.056,'#e1ded3','window-sill',.038);
    }
    panel(endWindow,.56,1.24,1.13,2.03,'#cacbc0','notice-case');
    panel(endWindow,1.32,2.49,1.10,2.00,'#bfc3be','notice-case');
    windowSet(sideWindow,2.0,4.55,1.11,2.04);windowSet(sideWindow,7.00,9.74,1.12,2.08);
    for(const [l,r] of [[1.91,4.63],[6.91,9.82]])for(let h=2.12;h<2.54;h+=.075)
      panel(sideWindow,l,r,h,h+.053,'#acb0a6','shutter-slat',.032);
    panel(endWindow,3.02,4.18,-.04,2.23,'#b6b2a1','door-frame');
    panel(endWindow,3.10,4.11,-.03,2.16,'#454f51','door',.015);
    panel(endWindow,3.17,4.03,.58,2.07,'#6d7979','glazing',.019);
    panel(endWindow,3.18,3.23,.93,1.21,'#d3d3c8','handle',.024);
    panel(endWindow,3.01,4.21,2.30,2.53,'#bdbeb4','notice-case',.014);
    panel(endWindow,4.60,6.49,-.03,2.29,'#4a4b48','roller-door');
    panel(endWindow,4.69,6.40,-.01,2.24,'#a1a6a1','roller-door',.010);
    for(let h=.13;h<=2.21;h+=.13)panel(endWindow,4.69,6.40,h,h+.016,'#858b85','shutter-slat',.015);
    for(let i=0;i<6;i++){
      const b=4.42+i*.38,q=b+.38,roof=h=>2.38+.16*(1-((h-5.56)/1.14)**2);
      face([cabin(-.13,b,roof(b)),cabin(.32,b,roof(b)),cabin(.32,q,roof(q)),cabin(-.13,q,roof(q))],'#9d9e92','shutter-canopy','pit-roof');
      face([cabin(-.13,b,roof(b)-.065),cabin(-.13,b,roof(b)),cabin(-.13,q,roof(q)),cabin(-.13,q,roof(q)-.065)],'#e1daca','shutter-canopy','pit-roof');
    }
    for(let i=0;i<2;i++)solidBox(cabin,-.86+i*.47,-.39+i*.47,2.92,6.52,-.76,-.26+i*.15,'#858780','steps','road-concrete');
    solidBox(cabin,.15,.25,.18,.28,-.55,eave-.10,'#777b77','downpipe','pit-roof',1);

    // Low protection at the curb is visible in the entrance photo. Keep
    // posts between the outer lane and cabin even where the two narrow.
    for(let u=-.80;u<=9.1;u+=1.35){
      const v=sidewalkLo(u)+.24;
      solidBox(ground,u-.042,u+.042,v-.042,v+.042,.18,1.03,'#e3e1d8','bollard','entry-plaza',1);
    }
    // The operator's Nov 2026 daylight panorama resolves the furniture on
    // the rounded pedestrian island. Dimensions and positions are photo fits.
    function fixedAt(u,v){
      const base=ground(u,v);
      return (a,b,z)=>({x:base.x+a*c-b*s,y:base.y+a*s+b*c,z:base.z+z});
    }
    function bench(u,v){
      const p=fixedAt(u,v);
      for(const x of [-.75,.75])solidBox(p,x-.035,x+.035,-.22,.22,.18,.67,'#4f5650','bench-frame','entry-plaza',1);
      for(const y of [-.17,0,.17])solidBox(p,-.95,.95,y-.07,y+.07,.58,.64,'#8b8065','bench-seat');
      for(const x of [-.79,.79])solidBox(p,x-.028,x+.028,.19,.24,.48,.99,'#515951','bench-frame','entry-plaza',1);
      for(const h of [.77,.89])solidBox(p,-.95,.95,.196,.250,h,h+.082,'#8a8167','bench-back');
    }
    for(const [u,v] of [[-25.6,13.0],[-30.6,13.7]])bench(u,v);
    for(const [u,v] of [[-21,8],[-21,11.5],[-26,12.5],[-30,11.9]]){
      const p=fixedAt(u,v),n=8;
      const ring=(r,z)=>Array.from({length:n},(_,i)=>p(r*Math.cos(i*2*Math.PI/n),r*Math.sin(i*2*Math.PI/n),z));
      const foot=ring(.21,.18),rim=ring(.235,1.06);
      for(let i=0;i<n;i++)face([foot[i],foot[(i+1)%n],rim[(i+1)%n],rim[i]],i%3?'#424643':'#515550','waste-bin');
      face(rim,'#626764','waste-bin');face(ring(.154,1.065),'#282b28','bin-opening','entry-plaza',1);
    }
    for(const [u,v] of [[-31.0,8.5],[-39.9,30.0]]){
      const p=fixedAt(u,v);solidBox(p,-.065,.065,-.065,.065,.10,5.55,'#686e68','lamp-post');
      solidBox(p,-.053,.053,-.65,.056,5.44,5.52,'#747970','lamp-post');
      solidBox(p,-.18,.18,-.85,-.45,5.32,5.47,'#90958b','lamp-head');
    }
    const cabinet=fixedAt(-17.1,13.5);
    solidBox(cabinet,-.55,.55,-.64,.64,.19,2.38,'#ac4637','red-cabinet');
    solidBox(cabinet,-.57,-.554,-.50,.49,.29,2.19,'#b8bbb0','cabinet-panel','entry-plaza',1);
    solidBox(cabinet,-.61,-.575,-.52,-.46,1.03,1.17,'#6a706a','cabinet-panel','entry-plaza',1);
    solidBox(cabinet,-.64,.64,-.73,.73,2.39,2.50,'#807d71','cabinet-cap');
    const kiosk=fixedAt(-22.3,24.2);
    solidBox(kiosk,-1.48,1.48,-1.02,1.02,.10,2.38,'#d3d4c6','white-kiosk');
    solidBox(kiosk,-1.54,1.54,-1.09,1.09,2.38,2.66,'#9c3d42','kiosk-fascia');
    solidBox(kiosk,-1.48,-1.43,-.96,.96,.29,2.20,'#b2b5aa','kiosk-shutter');
    for(let h=.38;h<2.20;h+=.14)solidBox(kiosk,-1.49,-1.48,-.93,.93,h,h+.012,'#989d94','kiosk-shutter','entry-plaza',1);
    function smallTree(u,v,spread){
      const p=fixedAt(u,v);
      const well=Array.from({length:10},(_,i)=>p(.83*Math.cos(i*Math.PI/5),.83*Math.sin(i*Math.PI/5),.193));
      face(well,'#716e5c','tree-well');solidBox(p,-.085,.085,-.085,.085,.19,2.65,'#625d4f','plaza-trunk');
      // Fine branches keep the view across the forecourt open as in the November panorama.
      for(let i=0;i<8;i++){
        const a=2*Math.PI*i/8,du=Math.cos(a)*spread,dv=Math.sin(a)*spread,h=3.2+(i%3)*.29;
        face([p(-.042,-.048,1.48),p(.048,.053,1.52),p(du+.018,dv+.018,h),p(du-.018,dv-.018,h)],'#5e5b4e','plaza-branch','entry-plaza',1);
        face([p(du*.65-.021,dv*.65,2.68),p(du*.65+.021,dv*.65,2.68),p(du*.76,dv*.76,3.67)],'#625e51','plaza-branch','entry-plaza',1);
      }
    }
    smallTree(-20.7,9.1,1.05);smallTree(-28.2,13.7,1.37);
    // DOP20 shows pale parking rows separated by darker circulation aisles.
    // The existing car-park apron supplies the underlying asphalt.
    const bays=[[-36,-31.0,21.2,44.3],[-26.2,-18.2,20.1,43.8],[-10.2,1.0,20.7,43.8],[-28.3,-2.0,52.2,57.7]];
    for(const [a,b,v,w] of bays){
      ribbon(a,b,()=>v,()=>w,'#999a90','bay-paving',.103,'road-concrete');
      const atEnd=w-v<8;
      const n=Math.floor((atEnd?b-a:w-v)/2.58);
      for(let j=0;j<=n;j++){
        const h=atEnd?a+j*(b-a)/n:v+j*(w-v)/n;
        const au=atEnd?h:a,bu=atEnd?h+.055:b,av=atEnd?v:h,bv=atEnd?w:h+.055;
        face([ground(au,av,.113),ground(bu,av,.113),ground(bu,bv,.113),ground(au,bv,.113)],'#c5c3ad','bay-mark','entry-plaza',1);
      }
    }
    // Compact planted islands at the ends of the two central parking rows.
    for(const [u,v] of [[-25,21],[-18.8,21],[-24.4,47],[-18.2,47],[-9.0,21.5],[-1.1,21.5],[-9.0,47],[-1.1,47]]){
      const sides=8,ring=Array.from({length:sides},(_,i)=>{const t=i*2*Math.PI/sides;return [u+1.34*Math.cos(t),v+1.02*Math.sin(t)];});
      face(ring.map(([a,b])=>ground(a,b,.126)),'#828561','planting-bed','grass');
      solidBox(ground,u-.09,u+.09,v-.09,v+.09,.13,2.12,'#696145','tree-trunk','tree-trunk',1);
      const p=ground(u,v,0),crown=(r,z,i)=>({x:p.x+Math.cos(2*Math.PI*i/sides)*r,y:p.y+Math.sin(2*Math.PI*i/sides)*r,z:p.z+z});
      for(let i=0;i<sides;i++){
        const n=i+1;
        face([crown(.52,1.57,i),crown(1.52,2.61,i),crown(1.52,2.61,n),crown(.52,1.57,n)],'#667455','plaza-tree');
        face([crown(1.52,2.61,i),crown(.65,3.79,i),crown(.65,3.79,n),crown(1.52,2.61,n)],i%3?'#74805a':'#6e7e56','plaza-tree');
        face([crown(.65,3.79,i),crown(0,4.1,i),crown(.65,3.79,n)],'#839065','plaza-tree');
      }
    }
    function contains(x,y,radius=0){
      const [u,v]=local({x,y});
      return covers.some(z=>u>=z.from-radius&&u<=z.to+radius&&v>=z.lo(u)-radius&&v<=z.hi(u)+radius);
    }
    return {faces,contains,footprint:xy};
  }
  const api={build};root.NordschleifeEntryPlaza=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
