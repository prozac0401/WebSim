/* The spectator follows one driver's launch. All effects use the race clock,
 * including when a frame is paused, stepped, or covers multiple gear changes. */
(function(root) {
  'use strict';
  const predictions = new WeakMap();
  const KICK_SECONDS = .84, GO_SECONDS = 1.15;

  function countdown(race,car) {
    if (car.entry.timing.format !== 'T13') return null;
    if (car.timingStartedAt != null) {
      // Only the real, interpolated beam crossing can turn the signal green.
      const age = race.time - car.timingStartedAt;
      return age >= 0 && age < GO_SECONDS ? {label:'GO',progress:age/GO_SECONDS} : null;
    }
    if (car.distance < -220 || car.entry.phase !== 'outlap') return null;
    // Here the car brakes for Hohenrain and then accelerates. Distance / current
    // speed would skip and repeat numbers. Build a three-second lead gradually
    // on approach instead of simulating the entire corner in one render frame.
    let forecast = predictions.get(car);
    if (!forecast || race.time-forecast.time>1) {
      forecast = race.fork([car]);
      predictions.set(car,forecast);
    }
    const driver = forecast.cars[0];
    const horizon = race.time+3*Math.min(1,(220+car.distance)/90);
    if (driver.timingStartedAt==null && forecast.time<horizon)
      forecast.step(horizon-forecast.time+.025);
    if (driver.timingStartedAt==null) return null;
    const left = driver.timingStartedAt - race.time;
    if (!(left > 0 && left <= 3)) return null;
    const digit = Math.ceil(left);
    return {label:String(digit),progress:digit-left};
  }

  function sample(race,car) {
    if (!car.entry || car.finished || car.dnf) return null;
    const signal = countdown(race,car);
    if (signal) return signal;
    const shift = car.entry.kickdown;
    if (!shift) return null;
    const progress = (race.time-shift.at)/KICK_SECONDS;
    if (!(progress>=0 && progress<1)) return null;
    const pulse = Math.sin(Math.PI*Math.min(1,progress*3)/2)*(1-progress)**2;
    return {label:'KICKDOWN',from:shift.from,to:shift.to,progress,pulse};
  }

  function drawSignal(ctx,width,height,cue,reduced) {
    // Anchor the ink itself to the centre, including the narrow '1'. Settle
    // quickly into reading size, then expand past the frame while fading out.
    const t=cue.progress;
    const grow=1-(1-Math.min(1,t/.28))**3;
    const scale=reduced ? 1 : .55+.47*grow+.28*t+6*t**4;
    const fade=Math.max(0,(t-.32)/.68);
    ctx.globalAlpha=reduced ? 1 : 1-fade*fade*(3-2*fade);
    ctx.translate(width/2,height/2);
    ctx.scale(scale,scale);
    const size=Math.min(height*.28,width*.37);
    ctx.font='bold '+size+'px Arial, sans-serif';
    ctx.textBaseline='alphabetic';
    ctx.textAlign='left';
    const m=ctx.measureText(cue.label);
    const x=(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2;
    const y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
    ctx.shadowColor='rgba(5,19,23,.62)';
    ctx.shadowBlur=size*.055;
    ctx.shadowOffsetY=size*.025;
    ctx.lineJoin='round';
    ctx.lineWidth=Math.max(2,size*.023);
    ctx.strokeStyle='rgba(12,35,38,.62)';
    ctx.strokeText(cue.label,x,y);
    ctx.fillStyle=cue.label==='GO'?'#78ffab':'#fff';
    ctx.fillText(cue.label,x,y);
  }

  function drawKickdown(ctx,w,h,cue,reduced,follow) {
    const t=cue.progress;
    if (follow && !reduced) {
      // Peripheral streaks leave the road, instruments and car unobscured.
      ctx.save();ctx.translate(w/2,h*.48);
      for (const side of [-1,1]) {
        ctx.save();ctx.scale(side,1);
        for (let i=0;i<15;i++) {
          const y=h*((i+.2)/15-.5), depth=(.05+.12*((i*7)%11)/10)*cue.pulse;
          ctx.globalAlpha=.65*cue.pulse;
          ctx.fillStyle=i%4?'#fffce0':'#ffb238';
          ctx.beginPath();ctx.moveTo(.5*w,y-1.7);ctx.lineTo(.5*w,y+2);
          ctx.lineTo(w*(.5-depth),y*(1-2*depth));ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.translate(w*.5,h*.36);
    const scale=Math.min(1.35,w/450,h/430);
    ctx.scale(scale,scale);
    if (!reduced) {
      ctx.globalAlpha=Math.min(1,5*(1-t));
      ctx.translate(0,-10*cue.pulse);
    }
    ctx.transform(1,0,-.16,1,0,0);
    ctx.fillStyle='#101d20';ctx.fillRect(-94,-17,188,34);
    ctx.fillStyle='#ffbc35';ctx.fillRect(-92,-15,104,30);
    ctx.fillRect(-102,-17,5,34);ctx.fillRect(-109,-17,3,34);
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='#0f171d';ctx.font='900 15px Arial,sans-serif';
    ctx.fillText('KICKDOWN',-40,1);
    ctx.fillStyle='#f5fcf5';ctx.font='bold 21px Arial,sans-serif';
    ctx.fillText(cue.from+' → '+cue.to,52,1);
  }

  function draw(ctx,width,height,cue,reduced,follow) {
    if (!cue) return;
    ctx.save();
    if (cue.label==='KICKDOWN') drawKickdown(ctx,width,height,cue,reduced,follow);
    else drawSignal(ctx,width,height,cue,reduced);
    ctx.restore();
  }

  const api=Object.freeze({sample,draw});
  root.NordschleifeStartCues=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
