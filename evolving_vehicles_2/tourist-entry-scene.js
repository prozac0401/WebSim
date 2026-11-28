/* Tourist access at Döttinger Höhe. Lane and barrier coordinates come from
 * NordschleifeEntry. Reader islands, 30 signs and striped booms follow the
 * Genesis Track Taxi entrance photograph; hardware dimensions are approximate. */
(function(root) {
  'use strict';
  const point=(x,y,z)=>({x,y,z});
  function build(route,terrainHeight,roadEdge) {
    if(!route)return null;
    const faces=[], gate=route.sample(route.gateDistance);
    const atGround=(x,y,z)=>(terrainHeight?.(x,y) ?? z)+.065;
    const surface=(x,y,z)=>point(x,y,atGround(x,y,z));
    const face=(list,vertices,fill,kind,extra={})=>list.push({vertices,fill,kind,...extra});
    function local(base,along,across,height) {
      const c=Math.cos(base.angle),s=Math.sin(base.angle);
      return point(base.x+along*c-across*s,base.y+along*s+across*c,base.z+height);
    }
    function fixedBox(base,x0,x1,y0,y1,z0,z1,colors,part) {
      const v=(x,y,z)=>local(base,x,y,z),lower=[v(x0,y0,z0),v(x1,y0,z0),v(x1,y1,z0),v(x0,y1,z0)],
        upper=[v(x0,y0,z1),v(x1,y0,z1),v(x1,y1,z1),v(x0,y1,z1)];
      face(faces,upper,colors[0],part);
      for(let i=0;i<4;i++){const j=(i+1)%4;face(faces,[lower[i],lower[j],upper[j],upper[i]],colors[1+i%2],part);}
    }
    const pavement='#56595a',paint='#dadbd1',metal=['#c7c9bf','#9daba8','#717e7e'],black=['#4a4c48','#292d30','#383e3c'];
    const roadParts={topSurface:true,road:true};
    const edgeLines=route.apronEdges;
    function parallel(line,offset){
      return line.map((p,i)=>{
        const a=line[Math.max(0,i-1)],b=line[Math.min(i+1,line.length-1)],dx=b.x-a.x,dy=b.y-a.y,n=Math.hypot(dx,dy);
        return point(p.x-offset*dy/n,p.y+offset*dx/n,p.z);
      });
    }
    // The surveyed outer lane boundaries run under the toll equipment. Pave
    // the shoulders carrying the outside island and the roadside fencing.
    const apron=edgeLines?[...parallel(edgeLines.left,-1.18),...parallel(edgeLines.right,.75).reverse()]:route.apron||[];
    function inRing(p,ring){
      let inside=false;
      for(let i=0,j=ring.length-1;i<ring.length;j=i++){
        const a=ring[i],b=ring[j];
        if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
      }
      return inside;
    }
    function cross(branch,s,offset,lift) {
      const b=branch.sample(s),x=b.x-Math.sin(b.angle)*offset,y=b.y+Math.cos(b.angle)*offset;
      const edge=roadEdge?.(b.centerS,x,y);
      const ground=atGround(x,y,b.z),d=edge?.distance??100;
      const blend=Math.max(0,Math.min(1,d/1.2));
      return {...point(x,y,(edge?edge.z+(ground-edge.z)*blend:ground)+lift),clearance:d};
    }
    function clippedStrip(vertices,fill,kind){
      // Terminate the slip-road precisely at the existing asphalt, including
      // its shoulder. In particular, no access lane stripe crosses the straight.
      const clipped=[];
      for(let i=0;i<vertices.length;i++){
        const a=vertices[i],b=vertices[(i+1)%vertices.length];
        if(a.clearance>=0)clipped.push(a);
        if((a.clearance<0)!==(b.clearance<0)){
          const f=a.clearance/(a.clearance-b.clearance);
          clipped.push(point(a.x+(b.x-a.x)*f,a.y+(b.y-a.y)*f,a.z+(b.z-a.z)*f));
        }
      }
      if(clipped.length>=3)face(faces,clipped,fill,kind,roadParts);
    }
    function strip(branch,from,to,left,right,fill,kind,lift=0) {
      const n=Math.ceil((to-from)/2);
      if(!n)return;
      let a=cross(branch,from,left,lift),b=cross(branch,from,right,lift);
      for(let i=1;i<=n;i++){
        const s=from+(to-from)*i/n,c=cross(branch,s,left,lift),d=cross(branch,s,right,lift);
        const vertices=[a,c,d,b];
        if(kind!=='asphalt'||!vertices.every(p=>inRing(p,apron)))clippedStrip(vertices,fill,kind);
        a=c;b=d;
      }
    }
    function lane(branch,end) {
      if(!branch || !(end>0))return;
      const half=branch.width/2;
      strip(branch,0,end,-half,half,pavement,'asphalt');
      for(const side of [-1,1])strip(branch,0,end,side*(half-.15),side*(half-.04),paint,'entry-edge',.018);
    }
    lane(route,route.length);
    if(route.returnRoute)lane(route.returnRoute,route.returnRoute.joinDistance);
    // Ear-clip the measured (potentially concave) apron, then drape a fine
    // grid of triangles over the same rendered terrain supporting the wheels.
    function paveTriangle(a,b,c,span=3) {
      const dist=(p,q)=>Math.hypot(q.x-p.x,q.y-p.y);
      const ab=dist(a,b),bc=dist(b,c),ca=dist(c,a),longest=Math.max(ab,bc,ca);
      if(longest>span){
        let x=a,y=b,z=c;
        if(bc===longest){x=b;y=c;z=a;}else if(ca===longest){x=c;y=a;z=b;}
        const m=point((x.x+y.x)/2,(x.y+y.y)/2,(x.z+y.z)/2);
        paveTriangle(x,m,z,span);paveTriangle(m,y,z,span);return;
      }
      face(faces,[a,b,c].map(q=>point(q.x,q.y,atGround(q.x,q.y,q.z)-.015)),pavement,'asphalt',roadParts);
    }
    function paveApron(ring,span) {
      const list=ring.slice();if(list.length<3)return;
      if(list[0].x===list.at(-1).x&&list[0].y===list.at(-1).y)list.pop();
      const orient=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      const winding=Math.sign(list.reduce((sum,a,i)=>{const b=list[(i+1)%list.length];return sum+a.x*b.y-a.y*b.x},0));
      while(list.length>2){
        const i=list.findIndex((b,i)=>{
          const a=list[(i+list.length-1)%list.length],c=list[(i+1)%list.length];
          return orient(a,b,c)*winding>1e-6 && !list.some(q=>q!==a&&q!==b&&q!==c&&
            orient(a,b,q)*winding>=0&&orient(b,c,q)*winding>=0&&orient(c,a,q)*winding>=0);
        });
        if(i<0)break;
        paveTriangle(list[(i+list.length-1)%list.length],list[i],list[(i+1)%list.length],span);list.splice(i,1);
      }
    }
    paveApron(apron);
    if(route.parkingApron)paveApron(route.parkingApron,5);
    function boundaryStrips(line,side){
      const cord=parallel(line,side*.15),edge=parallel(line,side*.03);
      for(let i=1;i<line.length;i++){
        const a=edge[i-1],b=edge[i],c=cord[i-1],d=cord[i],n=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/2);
        const along=(u,v,t)=>{
          const x=u.x+(v.x-u.x)*t,y=u.y+(v.y-u.y)*t;
          return point(x,y,atGround(x,y,u.z+(v.z-u.z)*t)+.015);
        };
        for(let j=0;j<n;j++)face(faces,[along(a,b,j/n),along(a,b,(j+1)/n),along(c,d,(j+1)/n),along(c,d,j/n)],paint,'entry-edge',roadParts);
      }
    }
    if(edgeLines){boundaryStrips(edgeLines.left,-1);boundaryStrips(edgeLines.right,1);}

    const gates=(route.gates || [gate]).map(q=>({...q,z:atGround(q.x,q.y,q.z),angle:q.angle??gate.angle}));
    const active=gates.reduce((best,g)=>Math.hypot(g.x-gate.x,g.y-gate.y)<Math.hypot(best.x-gate.x,best.y-gate.y)?g:best);
    const halfWidth=route.width/2, readerSide=-halfWidth-.12;
    function sign(base){
      const v=(y,z)=>local(base,-.58,readerSide+y,2.02+z);
      function disk(radius,depth,color){face(faces,Array.from({length:24},(_,i)=>{const q=v(radius*Math.cos(i*Math.PI/12),radius*Math.sin(i*Math.PI/12));return point(q.x-depth*Math.cos(base.angle),q.y-depth*Math.sin(base.angle),q.z);}),color,'entry-sign');}
      disk(.31,0,'#b52d31');disk(.244,.006,'#f3f1e8');
      const strokes=[
        [-.15,.105,-.045,.105],[-.15,.005,-.045,.005],[-.15,-.10,-.045,-.10],[-.045,.105,-.045,-.10],
        [.03,.105,.135,.105],[.03,-.10,.135,-.10],[.03,.105,.03,-.10],[.135,.105,.135,-.10]
      ];
      for(const [a,b,c,d] of strokes){
        const vertices=[[Math.min(a,c)-.014,Math.min(b,d)-.014],[Math.max(a,c)+.014,Math.min(b,d)-.014],[Math.max(a,c)+.014,Math.max(b,d)+.014],[Math.min(a,c)-.014,Math.max(b,d)+.014]]
          .map(([y,z])=>{const q=v(y,z);q.x-=.014*Math.cos(base.angle);q.y-=.014*Math.sin(base.angle);return q;});
        face(faces,vertices,'#242727','entry-sign');
      }
    }
    function arm(base,open) {
      const list=[],angle=open*88*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle),length=route.width+.08;
      const v=(d,x,h)=>local(base,x,readerSide+d*c-h*s,1.02+d*s+h*c);
      for(let i=0;i<9;i++){
        const a=i*length/9,b=(i+1)*length/9,fill=i%2?'#b82a31':'#eeeae0';
        const p=v(a,-.055,-.055),q=v(b,-.055,-.055),r=v(b,-.055,.055),t=v(a,-.055,.055);
        face(list,[p,q,r,t],fill,'entry-barrier-arm');
        face(list,[t,r,v(b,.055,.055),v(a,.055,.055)],fill,'entry-barrier-arm');
        face(list,[v(a,.055,.055),v(b,.055,.055),v(b,.055,-.055),v(a,.055,-.055)],fill,'entry-barrier-arm');
        face(list,[p,v(a,.055,-.055),v(b,.055,-.055),q],fill,'entry-barrier-arm');
      }
      return list;
    }
    for(const base of gates){
      const side=readerSide;
      // Tapered white island noses divide the approaching toll lanes.
      const stripe=(x,y)=>{const q=local(base,x,side+y,0);return surface(q.x,q.y,q.z);};
      for(const sign of [-1,1])face(faces,[stripe(-5.7,0),stripe(-2.7,sign*.46),stripe(-2.7,sign*.28)].map(q=>point(q.x,q.y,q.z+.019)),paint,'entry-edge',roadParts);
      fixedBox(base,-2.8,.85,side-.25,side+.25,.01,.12,['#777a71','#525752','#63645f'],'entry-island');
      fixedBox(base,-.22,.18,side-.17,side+.14,.12,1.11,metal,'entry-actuator');
      fixedBox(base,-1.14,-.80,side-.14,side+.15,.12,1.1,black,'entry-reader');
      fixedBox(base,-1.15,-.93,side+.15,side+.163,.74,.94,['#36738a','#56869a','#3c7289'],'entry-reader');
      fixedBox(base,-.56,-.49,side-.035,side+.035,.12,2.24,metal,'entry-sign-post');sign(base);
      if(base!==active)faces.push(...arm(base,0));
    }
    // The entrance photograph shows an open wire safety fence separating
    // the left of the readers from the main straight. Both ends stay on the
    // separator, clear of the mapped entry and exit throats.
    if(edgeLines){
      const end=parallel(edgeLines.left,-1.04);
      const row=end.filter(q=>{
        const dx=q.x-active.x,dy=q.y-active.y,along=dx*Math.cos(active.angle)+dy*Math.sin(active.angle);
        return along>=-42&&along<=33;
      });
      for(let j=1;j<row.length;j++){
        const a=row[j-1],b=row[j],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),n=Math.ceil(len/3.4),angle=Math.atan2(dy,dx);
        const vertex=(t,h)=>{const x=a.x+t*dx,y=a.y+t*dy;return point(x,y,atGround(x,y,a.z+t*(b.z-a.z))+h);};
        for(let i=0;i<n;i++){
          const t=i/n,u=(i+1)/n;
          fixedBox({...vertex(t,0),angle},-.037,.037,-.032,.032,0,2.48,metal,'entry-fence-post');
          for(const z of [.24,.68,1.13,1.58,2.03,2.4])face(faces,[vertex(t,z),vertex(u,z),vertex(u,z+.021),vertex(t,z+.021)],'#636b63','entry-fence-wire');
          const wires=6;
          for(let k=0;k<wires;k++){
            const f=t+(u-t)*k/wires;
            face(faces,[vertex(f,.24),vertex(f+.0004,.24),vertex(f+.0004,2.42),vertex(f,2.42)],'#70796d','entry-fence-wire');
          }
        }
      }
    }
    // The small message board on a single mast is visible behind the readers.
    const board=local(active,7,-halfWidth*2.5,0),screen={...board,angle:active.angle,z:atGround(board.x,board.y,active.z)};
    fixedBox(screen,-.12,.12,-.12,.12,0,4.1,metal,'entry-display');
    fixedBox(screen,-.12,.14,-1.28,1.28,3.45,4.8,black,'entry-display');

    if(route.gantry){
      const [a,b]=route.gantry.ends,span=Math.hypot(b.x-a.x,b.y-a.y);
      // The masts sit beside the main straight; the transverse beam is level.
      const base={...a,angle:Math.atan2(b.y-a.y,b.x-a.x),z:Math.max(a.z,b.z)+5.3};
      const panel=(t,y,z)=>local(base,t*span,y,z+.20*Math.sin(t*Math.PI));
      for(const t of [.038,.962]){
        const p=panel(t,0,0),foot=atGround(p.x,p.y,a.z+(b.z-a.z)*t)-base.z;
        fixedBox(base,t*span-.09,t*span+.09,-.35,-.15,foot,1.99,metal,'btg-gantry');
        fixedBox(base,t*span-.09,t*span+.09,.15,.35,foot,1.99,metal,'btg-gantry');
      }
      // Broad, slightly crowned black fascia photographed on the Döttinger
      // Höhe structure. The small red script is on the approach face.
      for(let i=0;i<8;i++){
        const u=i/8,v=(i+1)/8;
        for(const y of [-.27,.27])face(faces,[panel(u,y,0),panel(v,y,0),panel(v,y,1.86),panel(u,y,1.86)],'#292a30','btg-gantry-panel');
        face(faces,[panel(u,-.27,1.86),panel(v,-.27,1.86),panel(v,.27,1.86),panel(u,.27,1.86)],'#585a5c','btg-gantry-panel');
        face(faces,[panel(u,-.27,0),panel(v,-.27,0),panel(v,.27,0),panel(u,.27,0)],'#74777a','btg-gantry-panel');
      }
      const brand=(x,h)=>panel(.725-x/span,-.284,.38+h);
      face(faces,[[0,0],[.66,1.16],[2.02,1.16],[1.37,0]].map(([x,h])=>brand(x,h)),'#c72f45','btg-gantry-letter');
      // Narrow geometric lettering, drawn as strokes so the static scene
      // renderer can batch it at every zoom without a separate texture.
      const letters={
        A:[[[0,0],[.45,1],[.9,0]],[[.17,.36],[.73,.36]]],
        u:[[[0,.68],[0,.13],[.13,.03],[.62,.03],[.7,.12],[.7,.68]]],
        d:[[[.7,1.03],[.7,.02],[.13,.02],[0,.16],[0,.55],[.14,.68],[.7,.68]]],
        i:[[[.16,0],[.16,.68]],[[.16,.86],[.16,1]]],
        S:[[[.88,.93],[.73,1],[.18,1],[.03,.86],[.03,.66],[.16,.55],[.71,.49],[.84,.38],[.84,.15],[.7,.02],[.14,.02],[.02,.10]]],
        p:[[[0,-.26],[0,.67],[.55,.67],[.7,.54],[.7,.16],[.57,.03],[0,.03]]],
        o:[[[.12,.03],[0,.15],[0,.54],[.13,.67],[.58,.67],[.70,.54],[.70,.15],[.58,.03],[.12,.03]]],
        r:[[[0,0],[0,.67]],[[0,.51],[.19,.67],[.51,.67]]],
        t:[[[.20,.95],[.20,.16],[.32,.03],[.58,.03]],[[0,.67],[.59,.67]]]
      };
      let x=2.46;
      for(const letter of 'Audi Sport'){
        for(const line of letters[letter]||[])for(let i=1;i<line.length;i++){
          const [u,v]=line[i-1],[w,z]=line[i],len=Math.hypot(w-u,z-v),nx=-(z-v)/len*.045,ny=(w-u)/len*.045;
          face(faces,[[u+nx,v+ny],[w+nx,z+ny],[w-nx,z-ny],[u-nx,v-ny]].map(([xx,h])=>brand(x+xx*1.16,h*1.12)),'#cd384c','btg-gantry-letter');
        }
        x+=letter==='i'?.49:letter===' '?.55:1.11;
      }
    }
    const parking=route.parkingApron||[];
    const down=arm(active,0),up=arm(active,1);
    const branch=route.returnRoute||route,points=branch.points||[],bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
    for(const q of [...points,...apron,...parking]){bounds.minX=Math.min(bounds.minX,q.x);bounds.maxX=Math.max(bounds.maxX,q.x);bounds.minY=Math.min(bounds.minY,q.y);bounds.maxY=Math.max(bounds.maxY,q.y);}
    function contains(x,y,r=0){
      const margin=r+branch.width/2+1;
      if(x<bounds.minX-margin||x>bounds.maxX+margin||y<bounds.minY-margin||y>bounds.maxY+margin)return false;
      if(inRing({x,y},apron)||inRing({x,y},parking))return true;
      return points.some(q=>(q.x-x)**2+(q.y-y)**2<margin*margin);
    }
    return {faces,location:active,surface,contains,armFaces(open){return open<=0?down:open>=1?up:arm(active,open);}};
  }
  const api={build};root.TouristEntryScene=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
