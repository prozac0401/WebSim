/* Tourist access at Döttinger Höhe. Lane and barrier coordinates come from
 * NordschleifeEntry. Reader islands, 30 signs and striped booms follow the
 * Genesis Track Taxi entrance photograph; hardware dimensions are approximate. */
(function(root) {
  'use strict';
  const point=(x,y,z)=>({x,y,z});
  function build(route,terrainHeight,roadEdge,circuitPoints,plaza) {
    if(!route)return null;
    route=route.lanes?.middle||route;
    const faces=plaza ? plaza.faces.slice() : [], gate=route.sample(route.gateDistance);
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
      function panel(s0,s1,left,right,a,b,c,d,depth){
        const vertices=[a,c,d,b];
        if(kind==='asphalt'&&vertices.every(p=>inRing(p,apron)))return;
        // A bank seam can run diagonally through a road panel. Follow the
        // sampled ground on both shoulders, across the width and on the
        // actual render diagonal, retaining broad faces on planar ground.
        if(depth<4){
          const s=(s0+s1)/2,y=(left+right)/2;
          const leftMid=cross(branch,s,left,lift),rightMid=cross(branch,s,right,lift);
          const startMid=cross(branch,s0,y,lift),endMid=cross(branch,s1,y,lift);
          const center=cross(branch,s,y,lift);
          const error=(p,u,v)=>Math.abs(p.z-(u.z+v.z)/2);
          if(Math.max(error(leftMid,a,c),error(rightMid,b,d),error(startMid,a,b),
            error(endMid,c,d),error(center,a,d))>.018){
            panel(s0,s,left,y,a,startMid,leftMid,center,depth+1);
            panel(s0,s,y,right,startMid,b,center,rightMid,depth+1);
            panel(s,s1,left,y,leftMid,center,c,endMid,depth+1);
            panel(s,s1,y,right,center,rightMid,endMid,d,depth+1);
            return;
          }
        }
        clippedStrip(vertices,fill,kind);
      }
      let a=cross(branch,from,left,lift),b=cross(branch,from,right,lift);
      for(let i=1;i<=n;i++){
        const s=from+(to-from)*i/n,c=cross(branch,s,left,lift),d=cross(branch,s,right,lift);
        panel(from+(to-from)*(i-1)/n,s,left,right,a,b,c,d,0);
        a=c;b=d;
      }
    }
    const access=route.returnRoute||route,halfWidth=route.width/2;
    strip(access,0,access.length,-halfWidth,halfWidth,pavement,'asphalt');
    const plazaPaint=edgeLines&&route.gates?.length===3;
    // Only the common access road has two edges derived from a single
    // centreline. The paint inside the ticket plaza is surveyed separately.
    for(const side of [-1,1]){
      const a=side*(halfWidth-.15),b=side*(halfWidth-.04);
      if(!plazaPaint){strip(access,0,access.length,a,b,paint,'entry-edge',.018);continue;}
      const station=p=>(p.x-gate.x)*Math.cos(gate.angle)+(p.y-gate.y)*Math.sin(gate.angle);
      const boundary=side<0?edgeLines.left:edgeLines.right;
      const before=access.points.findLast(p=>station(p)<station(boundary[0]));
      const after=access.points.find(p=>station(p)>station(boundary.at(-1)));
      if(before)strip(access,0,before.s,a,b,paint,'entry-edge',.018);
      if(after)strip(access,after.s,access.length,a,b,paint,'entry-edge',.018);
    }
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
    const gates=(route.gates || [gate]).map(q=>({...q,z:atGround(q.x,q.y,q.z),angle:q.angle??gate.angle}));
    const active=gates.reduce((best,g)=>Math.hypot(g.x-gate.x,g.y-gate.y)<Math.hypot(best.x-gate.x,best.y-gate.y)?g:best);
    const readerSide=-halfWidth-.12;
    const station=p=>(p.x-active.x)*Math.cos(active.angle)+(p.y-active.y)*Math.sin(active.angle);
    const lateral=p=>-(p.x-active.x)*Math.sin(active.angle)+(p.y-active.y)*Math.cos(active.angle);
    // DOP20 paint readings are longitudinal/lateral metres in the central
    // gate frame. Interpolate both edges of each stroke on the terrain.
    const lineWidth=.11;
    const stroke=(x,y)=>[x,y-lineWidth/2,y+lineWidth/2];
    function ribbon(rows){
      function vertices([s,left,right]){
        const z=access.sample(access.gateDistance+s).z;
        return [left,right].map(y=>{
          const p=local(active,s,y,0);
          return point(p.x,p.y,atGround(p.x,p.y,z)+.018);
        });
      }
      let end=vertices(rows[0]);
      for(let i=1;i<rows.length;i++){
        const a=rows[i-1],b=rows[i],steps=Math.max(1,Math.ceil((b[0]-a[0])/1.5));
        for(let j=1;j<=steps;j++){
          const next=vertices(a.map((v,k)=>v+(b[k]-v)*j/steps));
          face(faces,[end[0],next[0],next[1],end[1]],paint,'entry-edge',roadParts);
          end=next;
        }
      }
    }
    // The white fork splits at one painted cross-section, skirts the raised
    // island and rejoins behind it. No independent divider runs through it.
    const islandFront=-3.2,islandBack=3.25,islandHalf=.42;
    function besideIsland(base,along,side){
      const inner=local(base,along,readerSide+side*islandHalf,0);
      const y=lateral(inner);
      return [station(inner),Math.min(y,y+side*lineWidth),Math.max(y,y+side*lineWidth)];
    }
    function island(base){
      const corners=[[islandFront,-1],[islandBack,-1],[islandBack,1],[islandFront,1]];
      const lower=corners.map(([along,side])=>{
        const p=local(base,along,readerSide+side*islandHalf,0);
        const z=access.sample(access.gateDistance+station(p)).z;
        return point(p.x,p.y,atGround(p.x,p.y,z)+.006);
      });
      const upper=lower.map(p=>point(p.x,p.y,p.z+.12));
      face(faces,upper,'#777a71','entry-island');
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        face(faces,[lower[i],lower[j],upper[j],upper[i]],i%2?'#63645f':'#525752','entry-island');
      }
    }
    function divider(base,approach,exit){
      const front=approach.map(([x,y])=>stroke(x,y)),back=exit.map(([x,y])=>stroke(x,y));
      ribbon(front);ribbon(back);
      for(const side of [-1,1]){
        const half=([x,a,b])=>[x,side<0?a:(a+b)/2,side<0?(a+b)/2:b];
        ribbon([half(front.at(-1)),besideIsland(base,islandFront,side)]);
        ribbon([besideIsland(base,islandBack,side),half(back[0])]);
      }
    }
    if(plazaPaint){
      const [outside,middle,right]=gates;
      divider(middle,[[-35.3,-1.60],[-25,-1.70],[-15,-1.80],[-8,-1.80]],
        [[7,-1.70],[10,-1.90],[25,-1.80],[27.7,-1.80]]);
      divider(right,[[-33,2.40],[-25,2.30],[-15,2.30],[-8,2.20]],
        [[7,2.20],[10,2.10],[25.5,2.00]]);
      // Against the fence the first island has a single lane-facing edge.
      const near=besideIsland(outside,islandFront,1),far=besideIsland(outside,islandBack,1);
      ribbon([stroke(-8,near[1]-.16),near]);
      ribbon([far,stroke(7,far[1]-.16)]);
      ribbon([[-35.5,5.40],[-15,5.40],[0,5.30],[4,5.20],[15.8,5.10]].map(([x,y])=>stroke(x,y)));
      // The outside line breaks across the mouth of the parking access.
      for(const [start,end] of [[17.3,18.7],[20,21.3],[22.5,24],[25,26.5],[27.5,29]])
        ribbon([stroke(start,5.1),stroke(end,5.1)]);
    }
    const white='#f1f0e5',blue='#165584',red='#ae2733',ink='#252b2c';
    // Coordinates are metres in the sign plane, positive right/up as seen
    // by the approaching driver. A few millimetres separate printed layers.
    function artwork(base,along,across,height){
      const polygon=(points,color,kind,depth=0)=>face(faces,points.map(([y,z])=>local(base,along-depth,across+y,height+z)),color,kind,{detail:1});
      const rect=(x,y,w,h,color,kind,d=0)=>polygon([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],color,kind,d);
      const circle=(x,y,r,color,kind,d=0,n=16)=>polygon(Array.from({length:n},(_,i)=>[
        x+r*Math.cos(i*2*Math.PI/n),y+r*Math.sin(i*2*Math.PI/n)]),color,kind,d);
      const line=(x,y,x2,y2,w,color,kind,d=0)=>{
        const len=Math.hypot(x2-x,y2-y),nx=-(y2-y)*w/(2*len),ny=(x2-x)*w/(2*len);
        polygon([[x+nx,y+ny],[x2+nx,y2+ny],[x2-nx,y2-ny],[x-nx,y-ny]],color,kind,d);
      };
      return {polygon,rect,circle,line};
    }
    function arrow(p,x,y,r,side){
      const kind='entry-direction-arrow',dx=side/Math.SQRT2,dy=side===0?1:-1/Math.SQRT2;
      const at=(u,v)=>[x+r*(u*dx-v*dy),y+r*(u*dy+v*dx)];
      p.polygon([at(-.70,-.13),at(.24,-.13),at(.24,.13),at(-.70,.13)],white,kind,.012);
      p.polygon([at(.16,-.43),at(.78,0),at(.16,.43)],white,kind,.013);
    }
    const tinyFont={D:['110','101','101','101','110'],V:['101','101','101','101','010'],F:['111','100','110','100','100'],Y:['101','101','010','010','010'],A:['010','101','111','101','101'],T:['111','010','010','010','010'],
      E:['111','100','110','100','111'],N:['101','111','111','111','101'],I:['1','1','1','1','1'],O:['111','101','101','101','111'],
      L:['100','100','100','100','111'],R:['110','101','110','101','101'],S:['111','100','111','001','111'],
      3:['110','001','011','001','110'],0:['010','101','101','101','010'],
      ä:['101','000','011','101','011'],r:['110','101','100','100'],m:['11010','10101','10101','10101'],
      s:['011','110','011','110'],c:['011','100','100','011'],h:['100','100','110','101','101'],
      u:['101','101','101','011'],t:['010','111','010','010','011'],z:['111','001','010','111']};
    function caption(p,word,x,y,pixel,color,kind='entry-caption',width=pixel){
      for(const c of word){
        const glyph=tinyFont[c];
        glyph.forEach((row,i)=>{
          for(const match of row.matchAll(/1+/g))p.rect(x+match.index*width,y+(glyph.length-1-i)*pixel,match[0].length*width,pixel,color,kind,.017);
        });
        x+=(glyph[0].length+1)*width;
      }
    }
    function straightSign(base,x,y,height){
      fixedBox(base,x-.03,x+.03,y-.03,y+.03,0,height+.12,metal,'entry-sign-post');
      const p=artwork(base,x-.04,y,height);
      p.circle(0,0,.266,white,'entry-straight');p.circle(0,0,.25,blue,'entry-straight',.005);arrow(p,0,0,.245,0);
    }
    function sign(base){
      const p=artwork(base,-.59,readerSide,1.72);
      fixedBox(base,-.58,-.53,readerSide-.35,readerSide+.35,.97,2.75,['#d6d9d2','#b5bdb9','#929c98'],'entry-regulation-panel');
      p.rect(-.34,-.74,.68,1.76,white,'entry-regulation-panel');
      // Surveillance camera silhouette above three small slashed pictograms.
      p.rect(-.215,.57,.43,.40,blue,'entry-camera-sign',.005);
      p.line(0,.97,0,.84,.026,white,'entry-camera-sign',.010);
      p.polygon([[-.13,.80],[.13,.86],[.16,.75],[-.10,.68]],white,'entry-camera-sign',.010);
      p.polygon([[-.13,.76],[-.17,.74],[-.15,.69],[-.11,.70]],white,'entry-camera-sign',.010);
      for(let i=-1;i<=1;i++){
        const x=i*.219,z=.405,k='entry-restriction-marks';
        p.circle(x,z,.093,red,k,.006);p.circle(x,z,.069,white,k,.010);
        if(i===1){p.rect(x-.050,z-.032,.102,.059,ink,k,.013);p.rect(x-.022,z+.023,.038,.018,ink,k,.013);}
        else{p.line(x-.033,z-.036,x-.016,z+.033,.023,ink,k,.013);p.circle(x+.015,z+.005,.025,ink,k,.013,8);}
        p.line(x-.054,z+.054,x+.054,z-.054,.017,red,k,.016);
      }
      p.circle(0,.01,.294,red,'entry-sign',.006,24);p.circle(0,.01,.229,white,'entry-sign',.010,24);
      // Round "30", with separate curves for the two lobes of the three.
      const digit=(coords)=>{for(let i=1;i<coords.length;i++)p.line(...coords[i-1],...coords[i],.027,ink,'entry-sign',.015);};
      digit([[-.156,.093],[-.128,.122],[-.076,.122],[-.047,.096],[-.050,.047],[-.096,.010],[-.053,-.010],[-.047,-.070],[-.073,-.104],[-.132,-.104],[-.163,-.076]]);
      digit([[.038,-.071],[.031,.089],[.058,.122],[.115,.122],[.140,.090],[.140,-.072],[.115,-.105],[.064,-.105],[.038,-.071]]);
      // The ticket-gate plate shows a 300 m extent between two upright
      // arrows, with the noise-abatement caption below its black border.
      p.rect(-.208,-.551,.416,.222,ink,'entry-auxiliary-sign',.005);
      p.rect(-.198,-.541,.396,.202,white,'entry-auxiliary-sign',.010);
      for(const x of [-.15,.15]){
        p.line(x,-.492,x,-.385,.013,ink,'entry-auxiliary-sign',.014);
        p.polygon([[x-.030,-.401],[x,-.365],[x+.030,-.401]],ink,'entry-auxiliary-sign',.015);
      }
      caption(p,'300m',-.098,-.497,.0185,ink,'entry-limit-distance',.0115);
      caption(p,'Lärmschutz',-.267,-.694,.017,ink,'entry-noise-caption',.013);
    }
    function reader(base){
      const p=artwork(base,-1.148,readerSide,.80);
      p.polygon([[-.128,.167],[.118,.142],[.118,.104],[-.128,.135]],'#d6a638','entry-reader-label',.005);
      p.rect(-.099,-.073,.198,.139,'#28708a','entry-reader-label',.008);
      caption(p,'DRIVE',-.081,.005,.008,white);caption(p,'SAFELY',-.088,-.053,.008,white);
      // Both exposed faces of the terminal carry the scan pad.
      for(const side of [-1,1]){
        const v=(x,z)=>local(base,x,readerSide+side*.156,z);
        face(faces,[v(-1.08,.78),v(-.89,.78),v(-.89,.93),v(-1.08,.93)],'#36697b','entry-reader-pad');
        face(faces,[v(-1.05,.86),v(-.92,.86),v(-.92,.88),v(-1.05,.88)],'#a4d4cc','entry-reader-pad');
      }
    }
    function islandDirections(base,directions){
      const span=directions.length===1?.18:.35;
      fixedBox(base,-2.63,-2.55,readerSide-span,readerSide+span,.14,1.14,['#d7dbd4','#afb9b6','#949e9a'],'entry-direction-panel');
      const p=artwork(base,-2.64,readerSide,.14);
      p.rect(-span,0,2*span,1,white,'entry-direction-panel');
      directions.forEach((direction,i)=>{
        const x=(i-(directions.length-1)/2)*.34;
        p.circle(x,.835,.149,blue,'entry-car-only',.005);
        p.polygon([[x-.105,.796],[x-.104,.845],[x-.085,.856],[x-.069,.899],[x+.067,.899],[x+.085,.856],[x+.103,.844],[x+.103,.796]],white,'entry-car-only',.010);
        p.polygon([[x-.073,.855],[x-.057,.885],[x+.055,.885],[x+.071,.855]],blue,'entry-car-only',.015);
        for(const s of [-1,1])p.rect(x+s*.071-.014,.776,.028,.028,white,'entry-car-only',.012);
        p.circle(x,.509,.143,red,'entry-access-limit',.005);p.circle(x,.509,.117,white,'entry-access-limit',.009);
        p.line(x-.111,.509,x+.111,.509,.009,ink,'entry-access-limit',.013);
        p.circle(x+.006,.591,.014,ink,'entry-access-limit',.013,8);
        for(const [a,b,c,d] of [[.006,.574,-.006,.550],[-.006,.550,-.034,.524],[-.005,.551,.024,.523],[0,.568,.033,.548]])
          p.line(x+a,b,x+c,d,.012,ink,'entry-access-limit',.014);
        for(const n of [-.048,.048])p.circle(x+n,.445,.022,ink,'entry-access-limit',.013,10);
        p.polygon([[x-.052,.453],[x-.010,.484],[x+.020,.478],[x+.050,.453],[x+.013,.453],[x-.017,.463]],ink,'entry-access-limit',.014);
        p.circle(x,.176,.149,blue,'entry-direction-blue',.005);arrow(p,x,.176,.148,direction);
      });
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
      for(const f of list)f.lane=base.lane;
      return list;
    }
    const leftmost=gates.reduce((a,b)=>lateral(a)<lateral(b)?a:b);
    for(const base of gates){
      const side=readerSide;
      island(base);
      fixedBox(base,-.22,.18,side-.17,side+.14,.12,1.11,metal,'entry-actuator');
      fixedBox(base,-1.14,-.80,side-.14,side+.15,.12,1.1,black,'entry-reader');
      reader(base);
      fixedBox(base,-.56,-.49,side-.035,side+.035,.12,2.75,metal,'entry-sign-post');sign(base);
      islandDirections(base,base===leftmost?[1]:[-1,1]);
      if(base===leftmost)straightSign(base,-.51,side,3.04);
    }
    // The separate straight-ahead sign stands on the pavement beyond the
    // red building, with space for a car to pass on the outside toll lane.
    const sidewalk=local(active,9,6.6,0);
    straightSign({...sidewalk,angle:active.angle,z:atGround(sidewalk.x,sidewalk.y,access.sample(access.gateDistance+9).z)},0,0,2.62);
    // Temporary cones continue the track-side separator past the toll plaza.
    // This spacing is a simulation estimate. Leave the nose of the merge open.
    const mergeLane=route.lanes?.left;
    if(mergeLane){
      for(let fromGate=36;fromGate<=68;fromGate+=4.5){
        const s=mergeLane.gateDistance+fromGate;
        const base={...cross(mergeLane,s,-halfWidth-.15,.012),angle:mergeLane.sample(s).angle};
        fixedBox(base,-.21,.21,-.21,.21,0,.045,black,'entry-cone-base');
        const ring=(radius,height)=>Array.from({length:8},(_,i)=>{
          const angle=i*Math.PI/4;
          return local(base,radius*Math.cos(angle),radius*Math.sin(angle),height);
        });
        let lower=ring(.165,.045);
        for(const [radius,height,fill] of [[.108,.28,'#e75c21'],[.071,.44,'#f3eee2'],[.029,.62,'#ee6326']]){
          const upper=ring(radius,height);
          for(let i=0;i<8;i++){
            const next=(i+1)%8;
            face(faces,[lower[i],lower[next],upper[next],upper[i]],fill,'entry-merge-cone');
          }
          lower=upper;
        }
        face(faces,lower,'#ee6326','entry-merge-cone');
      }
    }
    // The fence separating the toll lanes from the straight is mapped.
    // Render the gate-side stretch; use its actual position for the sign mast.
    const fence=route.tracksideFence||[];
    for(let j=1;j<fence.length;j++){
        const from=fence[j-1],to=fence[j],s0=station(from),s1=station(to);
        const clippedStart=Math.max(-42,s0),clippedEnd=Math.min(33,s1);
        if(clippedEnd<=clippedStart)continue;
        const at=s=>{
          const t=(s-s0)/(s1-s0);
          return point(from.x+(to.x-from.x)*t,from.y+(to.y-from.y)*t,from.z+(to.z-from.z)*t);
        };
        const a=at(clippedStart),b=at(clippedEnd),dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),n=Math.ceil(len/3.4),angle=Math.atan2(dy,dx);
        const vertex=(t,h)=>{const x=a.x+t*dx,y=a.y+t*dy;return point(x,y,atGround(x,y,a.z+t*(b.z-a.z))+h);};
        for(let i=0;i<n;i++){
          const t=i/n,u=(i+1)/n;
          fixedBox({...vertex(t,0),angle},-.037,.037,-.032,.032,0,2.48,metal,'entry-fence-post');
          for(const z of [.24,.68,1.13,1.58,2.03,2.4])face(faces,[vertex(t,z),vertex(u,z),vertex(u,z+.021),vertex(t,z+.021)],'#636b63','entry-fence-wire',{fencePart:'wire'});
          const wires=6;
          for(let k=0;k<wires;k++){
            const f=t+(u-t)*k/wires;
            face(faces,[vertex(f,.24),vertex(f+.0004,.24),vertex(f+.0004,2.42),vertex(f,2.42)],'#70796d','entry-fence-wire',{fencePart:'wire'});
          }
        }
        if(clippedStart<=-27&&-27<clippedEnd){
          // The approach fence carries a red-topped ATTENTION board. Its
          // triangular warning is readable; the fine print is unresolved.
          const q=at(-27),b={...q,z:atGround(q.x,q.y,q.z),angle:angle-Math.PI/2};
          const art=artwork(b,-.062,0,1.23);
          fixedBox(b,-.06,-.01,-.7,.7,.89,1.57,['#d6d8cf','#9ea59d','#828a83'],'entry-fence-notice-post');
          art.rect(-.7,-.34,1.4,.68,white,'entry-fence-notice');art.rect(-.7,.19,1.4,.15,red,'entry-fence-notice',.006);
          caption(art,'ATTENTION',-.63,.218,.018,white);
          art.polygon([[-.60,-.21],[-.21,-.21],[-.405,.119]],red,'entry-fence-notice',.007);
          art.polygon([[-.558,-.183],[-.25,-.183],[-.405,.079]],white,'entry-fence-notice',.012);
          art.line(-.405,.017,-.405,-.086,.028,ink,'entry-fence-notice',.015);art.circle(-.405,-.133,.016,ink,'entry-fence-notice',.015);
        }
        if(clippedStart<=7&&7<clippedEnd){
          const q=at(7),board=local({...q,angle},0,-.04,0);
          const screen={...board,angle:active.angle,z:atGround(board.x,board.y,board.z)};
          fixedBox(screen,-.12,.12,-.12,.12,0,4.1,metal,'entry-display');
          fixedBox(screen,-.12,.14,-1.28,1.28,3.45,4.8,black,'entry-display');
        }
    }

    // The photographed purple course-outline board stands beside the right
    // edge beyond the gates. Place the entire structure off the paved fan.
    if(edgeLines?.right&&circuitPoints?.length){
      const along=21,edge=edgeLines.right;
      for(let i=1;i<edge.length;i++){
        const a=edge[i-1],b=edge[i],s0=station(a),s1=station(b);
        if(along<s0||along>=s1)continue;
        const t=(along-s0)/(s1-s0),width=5.2;
        const q=local(active,along,lateral(a)+(lateral(b)-lateral(a))*t+.75+width/2+1.02,0);
        const board={...q,angle:active.angle,z:atGround(q.x,q.y,a.z+(b.z-a.z)*t)};
        for(const y of [-2.22,2.22])fixedBox(board,-.045,.045,y-.045,y+.045,0,1.96,metal,'entry-course-board-post');
        fixedBox(board,-.074,.074,-width/2,width/2,.61,2.05,['#484552','#514c59','#38394b'],'entry-course-board');
        const p=artwork(board,-.085,0,.65),k='entry-course-graphic';
        p.rect(-2.57,0,5.14,1.36,'#432d55',k);
        p.polygon([[-2.57,0],[.10,0],[-.39,1.36],[-2.57,1.36]],'#652b5b',k,.004);
        p.rect(-2.57,0,5.14,.16,'#32628b',k,.008);
        // Sample the actual circuit at uniform stations and fit it with a
        // single scale, preserving north/south and the measured proportions.
        const n=94,points=Array.from({length:n},(_,j)=>circuitPoints[Math.floor(j*circuitPoints.length/n)]);
        const minX=Math.min(...points.map(q=>q.x)),maxX=Math.max(...points.map(q=>q.x));
        const minY=Math.min(...points.map(q=>q.y)),maxY=Math.max(...points.map(q=>q.y));
        const scale=Math.min(2.35/(maxX-minX),1.06/(maxY-minY));
        const v=q=>[1.12+(q.x-(minX+maxX)/2)*scale,.77-(q.y-(minY+maxY)/2)*scale];
        for(let j=0;j<n;j++){
          const a=v(points[j]),b=v(points[(j+1)%n]);
          if(Math.hypot(a[0]-b[0],a[1]-b[1])>.002)p.line(...a,...b,.030,'#e8c1d5','entry-course-outline',.015);
        }
        break;
      }
    }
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
    // The world upload is shared by every lane and every watched car.
    // Draw only 3 cached booms near the ticket plaza, animating the selected one.
    const down=new Map(gates.map(g=>[g.lane,arm(g,0)]));
    const closed=[...down.values()].flat();
    const opened=new Map(gates.map(g=>[g.lane,gates.flatMap(other=>other===g?arm(g,1):down.get(other.lane))]));
    function armFaces(open,lane='middle'){
      if(!(open>0))return closed;
      const selected=gates.find(g=>g.lane===lane)||active;
      if(open>=1)return opened.get(selected.lane);
      return gates.flatMap(g=>g===selected?arm(g,open):down.get(g.lane));
    }
    const branch=route.returnRoute||route,points=branch.points||[],bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
    for(const q of [...points,...apron,...parking]){bounds.minX=Math.min(bounds.minX,q.x);bounds.maxX=Math.max(bounds.maxX,q.x);bounds.minY=Math.min(bounds.minY,q.y);bounds.maxY=Math.max(bounds.maxY,q.y);}
    function contains(x,y,r=0){
      if(plaza?.contains(x,y,r))return true;
      const margin=r+branch.width/2+1;
      if(x<bounds.minX-margin||x>bounds.maxX+margin||y<bounds.minY-margin||y>bounds.maxY+margin)return false;
      if(inRing({x,y},apron)||inRing({x,y},parking))return true;
      return points.some(q=>(q.x-x)**2+(q.y-y)**2<margin*margin);
    }
    return {faces,location:active,surface,contains,armFaces};
  }
  const api={build};root.TouristEntryScene=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
