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
    // A cell that straddles a crease in the packaged terrain may dip below
    // the ground even when its corners have clearance. Refine only there.
    function drapeTriangle(a,b,c,lift,part,fill,kind,depth=0){
      const between=(p,q,t=.5)=>{
        const x=p.x+(q.x-p.x)*t,y=p.y+(q.y-p.y)*t;
        return {x,y,z:terrain(x,y)+lift};
      };
      const ab=between(a,b),bc=between(b,c),ca=between(c,a);
      const x=(a.x+b.x+c.x)/3,y=(a.y+b.y+c.y)/3;
      const error=Math.max(ab.z-(a.z+b.z)/2,bc.z-(b.z+c.z)/2,
        ca.z-(c.z+a.z)/2,terrain(x,y)+lift-(a.z+b.z+c.z)/3);
      if(depth<5 && error>Math.max(.014,lift*.45)){
        drapeTriangle(a,ab,ca,lift,part,fill,kind,depth+1);drapeTriangle(ab,b,bc,lift,part,fill,kind,depth+1);
        drapeTriangle(ca,bc,c,lift,part,fill,kind,depth+1);drapeTriangle(ab,bc,ca,lift,part,fill,kind,depth+1);
      }else face([a,b,c],fill,part,kind);
    }
    function onGround(u,v,z,part,fill,kind,acrossRoad=false){
      const at=i=>acrossRoad?ground(v[i],u[i],z):ground(u[i],v[i],z);
      const a=at(0),b=at(1),c=at(2),d=at(3);
      drapeTriangle(a,b,c,z,part,fill,kind);drapeTriangle(a,c,d,z,part,fill,kind);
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
    function ribbon(from,to,lo,hi,fill,part,lift,kind,acrossRoad=false){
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
          onGround([a,b,b,a],[l,r,rr,ll],lift,part,fill,kind,acrossRoad);l=ll;r=rr;
        }
      }
      if(part==='forecourt'||part==='access-road')covers.push({from,to,lo,hi,acrossRoad});
    }
    const frontLimit=[[-58,10],[-50,12],[-44,19],parkFront[0],parkFront[1],
      [16,19.6],[21,17.7],[26,15.3],[31,12.4],[37,7.1]];
    const edgeStart=Math.max(edge[0][0],-58),edgeEnd=Math.min(edge.at(-1)[0],37);
    ribbon(edgeStart,edgeEnd,u=>edgeAt(u)+.42,u=>interpolate(frontLimit,u)+.09,
      '#737574','forecourt',.073,'pit-apron');
    // OSM 31010413/31009175 run between the two parking polygons to the L93.
    // DOP20 shows the carriageway flaring on both sides of the junction.
    // Cross sections [right of gate, nearer diner edge, nearer kiosk edge].
    function surveyedStrip(rows,across,part='access-road',lift=.086){
      const low=rows.map(([s,a])=>[s,a]),high=rows.map(([s,,b])=>[s,b]);
      for(let i=1;i<rows.length;i++)ribbon(rows[i-1][0],rows[i][0],s=>interpolate(low,s),
        s=>interpolate(high,s),'#686c6d',part,lift,'pit-apron',across);
    }
    surveyedStrip([[4.4,-53,-46],[8,-55,-38],[12,-55,-36.6],[18,-49.0,-36.3],
      [23,-47.7,-36.2],[38,-47.9,-36.2],[42,-48.3,-36.8],[48,-49.3,-36.8],
      [53,-49.6,-36.0],[57,-51.2,-34.2],[60,-53.0,-31.9],[62.9,-48.4,-38.1]],true);
    // Drive across the front of the diner to the south edge of way 123174927.
    // Its grass island is visible below the parking aisle near (-61,+4).
    surveyedStrip([[-72.0,8.4,17.7],[-67,8.2,19.2],[-62,8.1,19.6],[-58,7.7,19.4],
      [-55,6.3,20.3],[-53,3.4,20.3],[-50,2.0,21.1],[-47,2.1,20.3]],false,'access-road',.098);
    // Paved terrace on the mapped diner footprint and its northern access
    // drive (way 31009148). The open plaza has no painted parking stalls.
    surveyedStrip([[-67.5,17.2,38.0],[-64.1,16.2,39.4],[-59.2,15.0,39.7],
      [-51.7,15.2,40],[-48.1,17.8,39.7],[-47,19.1,39.3]],false,'forecourt',.092);
    surveyedStrip([[-85,39.7,46.6],[-74,40.6,47.9],[-65,41.3,49.3],[-59,40,50.0],
      [-54,39.3,51.2],[-49,39.2,51.8],[-46,39.2,50.7]],false,'access-road',.095);

    // The county-road roundabout (OSM way 31009144 v20) has a green
    // central island. Preserve the island and the roadside verges.
    const circle=[[-38.5,91.3],[-34.9,89.5],[-31.9,86.7],[-29.8,83.2],[-28.7,79.2],
      [-28.8,75.1],[-30.1,71.2],[-32.4,67.7],[-35.6,65.1],[-39.5,63.4],[-43.6,63.0],
      [-48.1,63.9],[-52.1,66.1],[-55.2,69.4],[-57.1,73.6],[-57.6,78.1],[-56.7,82.7],
      [-54.4,86.7],[-50.9,89.8],[-46.6,91.6],[-42.6,92.0]];
    function roadPath(path,width,part,lift,closed=false){
      const n=path.length;
      const edges=path.map(([u,v],i)=>{
        const a=path[closed?(i+n-1)%n:Math.max(0,i-1)],b=path[closed?(i+1)%n:Math.min(n-1,i+1)];
        const du=b[0]-a[0],dv=b[1]-a[1],k=width/(2*Math.hypot(du,dv));
        return [[u-k*dv,v+k*du],[u+k*dv,v-k*du]];
      });
      const blend=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
      const stripCount=Math.ceil(width/1.9),last=closed?n:n-1;
      for(let i=0;i<last;i++){
        const j=(i+1)%n,nSteps=Math.ceil(Math.hypot(path[i][0]-path[j][0],path[i][1]-path[j][1])/2.5);
        for(let step=0;step<nSteps;step++){
          const a=blend(edges[i][0],edges[j][0],step/nSteps),b=blend(edges[i][1],edges[j][1],step/nSteps);
          const c=blend(edges[i][0],edges[j][0],(step+1)/nSteps),d=blend(edges[i][1],edges[j][1],(step+1)/nSteps);
          for(let k=0;k<stripCount;k++){
            const q=[blend(a,b,k/stripCount),blend(c,d,k/stripCount),blend(c,d,(k+1)/stripCount),blend(a,b,(k+1)/stripCount)];
            onGround(q.map(p=>p[0]),q.map(p=>p[1]),lift,part,'#686d70','pit-apron');
          }
        }
        const a=path[i],b=path[j],du=b[0]-a[0],dv=b[1]-a[1],length2=du*du+dv*dv;
        corridors.push({u:a[0],v:a[1],du,dv,length2,half:width*.5});
      }
    }
    const corridors=[];
    roadPath(circle,7.4,'l93-roundabout',.092,true);
    // Neighbouring L93 and ticket-area approaches follow the mapped axes.
    roadPath([[-57.6,78.1],[-65.5,76.6],[-77.8,73.3],[-87.6,70.4],[-98.2,65.6],
      [-112.5,57.1],[-134.0,42.6],[-146.6,34.8],[-158.9,28.5],[-171.5,23.6]],6.7,'l93-road',.083);
    roadPath([[-28.8,75.1],[-18.9,74.0],[-8.9,72.7],[17.8,69.5],[28.7,69.7],
      [40.7,70.7],[58.1,73.6],[78.3,80.8],[85.5,84.4],[100.2,91.8],[109.2,96.8]],6.7,'l93-road',.083);
    roadPath([[-46.6,91.6],[-48,97.4],[-50.4,102.1],[-54.4,105.7],[-59.1,107.3],
      [-97.5,114.4],[-116.4,116.9]],5.3,'l93-access',.082);

    // Dashes and the painted splitter are discernible in the orthophoto.
    for(let v=10;v<57;v+=3.30){
      const u=-42.58-(v-10)*.013;
      onGround([u-.058,u-.072,u+.052,u+.066],[v,v+1.25,v+1.25,v],.119,'access-mark','#d3d2c7','entry-plaza');
    }
    for(const [a,b] of [[[-43.5,55.4],[-45.6,60.0]],[[-45.6,60],[-41.2,60]],[[-41.2,60],[-43.5,55.4]]]){
      const du=b[0]-a[0],dv=b[1]-a[1],k=.082/Math.hypot(du,dv);
      onGround([a[0]-k*dv,b[0]-k*dv,b[0]+k*dv,a[0]+k*dv],
        [a[1]+k*du,b[1]+k*du,b[1]-k*du,a[1]-k*du],.122,'splitter-mark','#d8d7cb','entry-plaza');
    }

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
    function groundedBox(point,x0,x1,y0,y1,top,fill,part,kind){
      const corners=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
      let bottom=Infinity;
      for(let i=0;i<4;i++){
        const [a,b]=corners[i],[x,y]=corners[(i+1)%4],steps=Math.ceil(Math.hypot(x-a,y-b));
        for(let j=0;j<steps;j++){
          const p=point(a+(x-a)*j/steps,b+(y-b)*j/steps,0);
          bottom=Math.min(bottom,terrain(p.x,p.y)-p.z);
        }
      }
      solidBox(point,x0,x1,y0,y1,bottom-.15,top,fill,part,kind);
    }
    // The pale metal barrel roof overhangs the walls. Photos show a shallow
    // curved end fascia, grey plinth, red render, gutter and service windows.
    const over=.32,base=.28,eave=3.05,wall='#a13635',shadowWall='#973232';
    groundedBox(cabin,over,len-over,over,width-over,base,'#92928c','plinth','road-concrete');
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
    groundedBox(cabinet,-.55,.55,-.64,.64,2.38,'#ac4637','red-cabinet');
    solidBox(cabinet,-.57,-.554,-.50,.49,.29,2.19,'#b8bbb0','cabinet-panel','entry-plaza',1);
    solidBox(cabinet,-.61,-.575,-.52,-.46,1.03,1.17,'#6a706a','cabinet-panel','entry-plaza',1);
    solidBox(cabinet,-.64,.64,-.73,.73,2.39,2.50,'#807d71','cabinet-cap');
    const kiosk=fixedAt(-22.3,24.2);
    groundedBox(kiosk,-1.48,1.48,-1.02,1.02,2.38,'#d3d4c6','white-kiosk');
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
      if(covers.some(z=>{
        const a=z.acrossRoad?v:u,b=z.acrossRoad?u:v;
        return a>=z.from-radius&&a<=z.to+radius&&b>=z.lo(a)-radius&&b<=z.hi(a)+radius;
      }))return true;
      return corridors.some(p=>{
        const t=Math.max(0,Math.min(1,((u-p.u)*p.du+(v-p.v)*p.dv)/p.length2));
        return (u-p.u-t*p.du)**2+(v-p.v-t*p.dv)**2<(p.half+radius)**2;
      });
    }
    return {faces,contains,footprint:xy};
  }
  const api={build};root.NordschleifeEntryPlaza=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
