/* Mapped walls and photographed surfaces on the Nordschleife.
 * Stations follow the T13 centreline; positive offsets lie to the driver's right.
 * Survey sources, image times and limits are in data/environment/NORDSCHLEIFE-WALLS.md. */
(function(root){
  'use strict';
  const profiles={
    t13:[[-43.3,3.4],[-38.8,3.7],[-33.7,4],[-27.2,4.6],[-18,4.5],[-6,4.5],[65.1,5.2],[98.1,5.1],[130.6,4],[163.1,3.9]],
    left:[[7928.6,-8.7],[7946.6,-8.2],[7956.7,-7.8],[7965.4,-8.4],[7973.1,-8.8],[7980.8,-10.3],[7990.5,-11.6],[8007,-11.9],[8020.8,-12.3],[8038.7,-12.2],[8061.7,-12.4],[8075.4,-11.7],[8090.9,-11.6],[8115.4,-11.5],[8146.5,-10.9],[8168.1,-11.2],[8176.1,-12.2],[8182.9,-13.3],[8188.1,-13.4],[8195.3,-11.9],[8202.2,-10.3],[8233.5,-9.2]],
    right:[[7852.2,15.7],[7860.3,18.4],[7877.7,19.8],[7893.2,19.5],[7913.5,17.8],[7944,13.6],[7957.7,12.8],[7973,15.5],[7984.8,15.8],[7996.4,15.3],[8013.6,13.6],[8020.7,10.7]]
  };
  function offset(profile,s){
    let i=1;while(i<profile.length-1&&profile[i][0]<s)i++;
    const [a,x]=profile[i-1],[b,y]=profile[i];
    return x+(y-x)*Math.max(0,Math.min(1,(s-a)/(b-a)));
  }
  // Two digits encode one point on a 2 by 4 grid. Each string is one pen stroke.
  const glyph={
    A:['001420','0111'],B:['00041423221202','1221201000'],E:['24040020','0212'],
    F:['000424','0212'],H:['0004','2024','0212'],I:['1014'],K:['0004','240220'],X:['0024','0420'],
    L:['040020'],M:['0004122420'],N:['00042024'],O:['1000010314242321201000'],
    R:['0004142423120220'],S:['241404031221201000'],T:['0424','1410'],U:['0401102024'],
    Y:['041224','1210'],W:['0400112024'],D:['00041423211000']
  };
  function build(track,road,heightAt){
    if(track?.id!=='de-20832'||!road?.sample||typeof heightAt!=='function') return {faces:[]};
    const faces=[],pts=new Map();let featureId='';
    const face=(vertices,fill,kind='trackside-wall',extra)=>faces.push({vertices,fill,kind,featureId,...extra});
    function at(s,d,h=0){
      let p=pts.get(s);if(!p){p=road.sample(s);pts.set(s,p);}
      const x=p.x-Math.sin(p.angle)*d,y=p.y+Math.cos(p.angle)*d,terrain=heightAt(x,y);
      // Both noise screens cross the Adenau road bridge. There the road deck,
      // rather than the ground below the parapet, supports the screen.
      const z=(s>=8019.8&&s<=8039.8)?Math.max(terrain??p.z,p.z-.12):(terrain??p.z);
      return {x,y,z:z+h};
    }
    function wallMapper(profile,side,start,end,spacing){
      const post=[],count=Math.ceil((end-start)/spacing);
      for(let i=0;i<=count;i++){
        const s=Math.min(end,start+i*spacing),d=side*Math.max(track.width*.5+.20,Math.abs(offset(profile,s)));
        const a=road.sample(s),q=at(s,d);
        // The banks in the 48 m terrain grid cut across the narrow verge.
        // The noise plates and pit wall follow the elevation of the carriageway.
        // Cap crossfall at the footing, with separate below-grade foundation faces.
        const rise=Math.min(.55,Math.max(-.25,q.z-a.z));
        post.push({x:q.x,y:q.y,z:a.z+rise,foot:q.z,nx:side*Math.sin(a.angle),ny:-side*Math.cos(a.angle)});
      }
      function P(s,z,ink=0){
        const k=Math.min(count-1,Math.max(0,Math.floor((s-start)/spacing)));
        const a=post[k],b=post[k+1],d=start+k*spacing,t=Math.max(0,Math.min(1,(s-d)/(Math.min(d+spacing,end)-d)));
        const mix=key=>a[key]+(b[key]-a[key])*t;
        return {x:mix('x')+mix('nx')*ink,y:mix('y')+mix('ny')*ink,z:mix('z')+z};
      }
      for(let i=1;i<post.length;i++){
        const a=post[i-1],b=post[i];
        if(Math.min(a.foot-a.z,b.foot-b.z)<-.14){
          const bottom=q=>({x:q.x,y:q.y,z:Math.min(q.foot-.1,q.z-.14)});
          face([bottom(a),bottom(b),{x:b.x,y:b.y,z:b.z},{x:a.x,y:a.y,z:a.z}],'#737675','wall-foundation');
        }
      }
      return P;
    }
    function quad(P,s,e,low,high,color,ink=0,kind='trackside-wall'){
      face([P(s,low,ink),P(e,low,ink),P(e,high,ink),P(s,high,ink)],color,kind);
    }
    function stroke(P,points,w,color,ink=.025){
      for(let i=1;i<points.length;i++){
        const [x,y]=points[i-1],[u,v]=points[i],l=Math.hypot(u-x,v-y);if(!l)continue;
        const dx=(y-v)*w/(2*l),dy=(u-x)*w/(2*l);
        face([[x+dx,y+dy],[u+dx,v+dy],[u-dx,v-dy],[x-dx,y-dy]].map(([a,b])=>P(a,b,ink)),color,'wall-graphic');
      }
    }
    function lettering(P,text,start,base,h,advance,weight,color,ink=.04){
      for(const [j,ch] of [...text].entries())for(const line of glyph[ch]||[]){
        const v=[];for(let i=0;i<line.length;i+=2)v.push([start+j*advance+(+line[i])*.38*advance,base+(+line[i+1])*h/4]);
        stroke(P,v,weight,color,ink);
      }
    }
    featureId='t13-pit-wall';
    const t13=wallMapper(profiles.t13,1,-43.3,163.1,2.7), livery=['#c9432f','#83b4cb','#264066'];
    for(let s=-43.3;s<163.1;s+=2.7){
      const e=Math.min(163.1,s+2.7),colored=s>=-7&&s<138;
      if(colored)face([t13(s,-.15),t13(e,-.15),t13(e+.25,.91),t13(s+.25,.91)],livery[Math.floor((s+8)/2.7)%3]);
      else quad(t13,s,e,-.15,.91,'#90958d');
      if(colored)quad(t13,s,e,.91,1.97,'#191d20');
    }
    // An original vector rendering of the alternating roundel and M board in
    // the 2022 footage. On the right wall reading direction is against travel.
    for(let s=-3;s<136;s+=5.45){
      const P=(x,y,ink)=>t13(s-x,y,ink),cy=1.45;
      const vertex=(r,a)=>P(r*Math.cos(a),cy+r*Math.sin(a),.029);
      for(let i=0;i<20;i++){
        const a=2*Math.PI*i/20,b=2*Math.PI*(i+1)/20;
        face([vertex(.416,a),vertex(.416,b),vertex(.398,b),vertex(.398,a)],'#e6e9de','wall-graphic');
        face([P(0,cy,.029),vertex(.276,a),vertex(.276,b)],(Math.floor(i/5)%2)?'#e7e8df':'#528eb8','wall-graphic');
      }
      lettering(P,'BMW',-.178,1.754,.072,.117,.015,'#dcded5',.034);
      const G=(arr,col)=>face(arr.map(([x,y])=>P(x,y,.031)),col,'wall-graphic');
      for(let j=0;j<3;j++){const x=.82+j*.135;G([[x,1.21],[x+.137,1.21],[x+.35,1.68],[x+.213,1.68]],['#76b7d4','#394e8a','#cf4637'][j]);}
      G([[1.23,1.21],[1.45,1.68],[1.58,1.68],[1.49,1.21]],'#e9eae4');
      G([[1.49,1.21],[1.49,1.62],[1.58,1.68],[1.62,1.42]],'#e9eae4');
      G([[1.55,1.21],[1.76,1.68],[1.90,1.68],[1.66,1.21]],'#e9eae4');
      G([[1.76,1.21],[1.76,1.58],[1.90,1.68],[1.92,1.21]],'#e9eae4');
    }
    featureId='breidscheid-left-acoustic';
    const left=wallMapper(profiles.left,-1,7928.6,8233.5,4.1);
    featureId='breidscheid-right-acoustic';
    const right=wallMapper(profiles.right,1,7944,8020.7,4.1);
    function acoustic(P,start,end,isLeft){
      for(let i=0,s=start;s<end;i++,s=start+i*4.1){
        const e=Math.min(end,s+4.1),light=isLeft&&s>8140;
        const h=isLeft?(light?2.88:3.18):2.96;
        const col=(light?['#9c9d93','#a1a298','#989b92']:['#808c94','#879199','#7e8992'])[i%3];
        quad(P,s,e,-.25,h,col);
        quad(P,s,Math.min(e,s+.092),0,h+.035,light?'#bcbbb0':'#a0a8a9',.019);
        if(!light)for(let z=.48;z<h;z+=.47)quad(P,s,e,z,z+.032,'#727d85',.015);
      }
    }
    featureId='breidscheid-left-acoustic';acoustic(left,7928.6,8233.5,true);
    featureId='breidscheid-right-acoustic';acoustic(right,7944,8020.7,false);
    // The inclined wire extensions are distinct from the solid noise panels.
    for(const [P,start,end,id] of [[left,7942,8038.7,'breidscheid-left-acoustic'],[right,7950,8020.7,'breidscheid-right-acoustic']]){
      featureId=id;
      for(let s=start;s<end;s+=5.1){
        const e=Math.min(end,s+5.1),h=P===left?3.18:2.96;
        face([P(s,h-.02,.04),P(s+.065,h-.02,.04),P(s+.065,h+.38,.22),P(s,h+.38,.22)],'#a8b1b1','fence-post',{detail:1});
        for(const t of [.16,.34])face([P(s,h+t,.04+t*.47),P(e,h+t,.04+t*.47),P(e,h+t+.018,.04+t*.47),P(s,h+t+.018,.04+t*.47)],'#818b8c','fence-wire',{detail:1});
      }
    }
    // High-contrast outlines were visible on the approach. The shorter, faded
    // strokes are illustrative where low-resolution lettering is unreadable.
    featureId='breidscheid-wall-writing';
    const tags=[[[0,.35],[.5,1.35],[1.1,1.54],[1.62,1.38],[1.5,.62],[.96,.54],[1.55,1.30],[2,1.36],[2.3,1.05],[1.92,.32],[2.77,.44],[3.1,1.43],[3.71,1.48],[4.06,1.03],[3.72,.45],[4.5,.54]],
      [[0,.6],[.3,1.35],[1.1,1.55],[1.55,1.14],[.64,.84],[.35,.42],[1.43,.5],[2.1,1.48],[2.7,1.5],[2.25,.6],[3.1,1.15],[3.72,1.43],[4.05,1],[3.22,.5]]];
    for(const [s,w,color,k] of [[7934,2.3,'#4c505b',0],[7946,2.6,'#a07170',1],[7966,1.15,'#5c6167',1],[7994,1.45,'#68717a',0],[8010,1.3,'#666c72',1]]){
      stroke(left,tags[k].map(([x,y])=>[s+x*w,.58+y]),.067,color);
    }
    // The smile just downstream of the outlines and the spaced lettering on the uphill screen.
    const ring=Array.from({length:21},(_,i)=>[7980+1.3*Math.cos(i*Math.PI/10),1.67+.8*Math.sin(i*Math.PI/10)]);
    stroke(left,ring,.065,'#50575c');stroke(left,[[7979.48,1.52],[7979.75,1.33],[7980.23,1.32],[7980.53,1.55]],.05,'#50575c');
    for(const s of [7979.55,7980.4])stroke(left,[[s,1.72],[s+.02,1.94]],.07,'#50575c');
    featureId='exmuehle-wall-writing';
    lettering(left,'LIME',8192,.94,1.08,1.04,.085,'#a45448');
    lettering(left,'FOT',8198,.94,1.13,1.05,.062,'#474a45');
    lettering(left,'NATRASU',8206,.81,1.33,2.0,.088,'#474c46');
    // Uprights and diagonal steel members are real mesh faces. The gantry is
    // skewed to the road, with the advertisement's plain reverse facing T13.
    featureId='hohenrain-gantry';
    const cross=d=>20786.2+.21*d,base=road.sample(20786.2).z;
    const frame=(d,z,row=0)=>{const p=at(cross(d)+row,d);return {...p,z:base+z};};
    const girder=(d,z,e,h,w,col,row=0)=>{
      const len=Math.hypot(e-d,h-z),nx=(z-h)*w/(2*len),ny=(e-d)*w/(2*len);
      face([[d+nx,z+ny],[e+nx,h+ny],[e-nx,h-ny],[d-nx,z-ny]].map(([u,v])=>frame(u,v,row)),col,'gantry-steel');
    };
    for(const d of [-9,9]){
      for(const row of [-.6,.6]){
        const foot=at(cross(d)+row,d).z-base;
        girder(d,Math.min(foot,0)-.2,d,6.80,.19,'#515858',row);
        girder(d+.45,Math.min(foot,0)-.2,d+.45,6.78,.12,'#646b69',row);
      }
    }
    for(const row of [-.6,.6]){
      girder(-9,5.28,9.45,5.28,.14,'#414a4e',row);
      girder(-9,6.72,9.45,6.72,.11,'#56605f',row);
      for(let i=0;i<10;i++)girder(-9+i*1.84,i%2?6.70:5.3,-9+(i+1)*1.84,i%2?5.3:6.70,.062,'#555e5d',row);
    }
    face([frame(-4.3,5.38,.67),frame(8.4,5.38,.67),frame(8.4,6.28,.67),frame(-4.3,6.28,.67)],'#767d7c','gantry-panel');
    featureId='exmuehle-section-sign';
    // Right-hand board appears above the guardrail, facing arriving traffic.
    const anchor=at(8204,9),angle=road.sample(8204).angle,dx=Math.cos(angle),dy=Math.sin(angle);
    anchor.z=Math.max(anchor.z,road.sample(8204).z-.25);
    const sign=(x,z,ink=0)=>({x:anchor.x-dy*x-dx*ink,y:anchor.y+dx*x-dy*ink,z:anchor.z+z});
    for(const x of [-1.2,1.2]){
      const f=sign(x,0),foot=Math.min(0,(heightAt(f.x,f.y)??anchor.z)-anchor.z)-.08;
      face([sign(x-.04,foot),sign(x+.04,foot),sign(x+.04,2.9),sign(x-.04,2.9)],'#767c76','trackside-sign');
    }
    face([sign(-1.65,1.94),sign(1.65,1.94),sign(1.65,3.12),sign(-1.65,3.12)],'#262a29','trackside-sign');
    lettering(sign,'EX MUHLE',-.92,2.79,.19,.25,.025,'#cdccc3');
    face([sign(-1.57,2.68,.02),sign(1.57,2.68,.02),sign(1.57,2.71,.02),sign(-1.57,2.71,.02)],'#aaa9a0','wall-graphic');
    stroke(sign,[[-1.35,2.44],[-1.18,2.22],[-1.00,2.44]],.075,'#bd4c49',.03);
    lettering(sign,'YOKOHAMA',-.92,2.22,.25,.29,.035,'#dddcd4');
    return {faces};
  }
  const api={build,profiles};root.NordschleifeTrackside=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
