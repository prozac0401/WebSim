/* The spectator follows one driver's launch. All effects use the race clock,
 * including when a frame is paused, stepped, or covers multiple gear changes. */
(function(root) {
  'use strict';
  const predictions = new WeakMap();
  const DIGIT_SECONDS=2, COUNTDOWN_SECONDS=3*DIGIT_SECONDS, GO_SECONDS=1.15;

  function countdown(race,car) {
    if (car.timingStartedAt != null) {
      // Only the real, interpolated beam crossing can turn the signal green.
      const age = race.time - car.timingStartedAt;
      return age >= 0 && age < GO_SECONDS ? {label:'GO',progress:age/GO_SECONDS} : null;
    }
    // Use a longer horizon on fast starting straights. Anticipate braking
    // and shifts by advancing a private copy of the watched car, spreading
    // the six-second forecast across frames as it approaches the line.
    const approach = car.flyingStart ? 550 : 405;
    if (car.distance < -approach || (car.entry && car.entry.phase !== 'outlap')) return null;
    let forecast = predictions.get(car);
    if (!forecast || race.time-forecast.time>1) {
      forecast = race.fork([car]);
      predictions.set(car,forecast);
    }
    const driver = forecast.cars[0];
    const horizon = race.time+COUNTDOWN_SECONDS*Math.min(1,(approach+car.distance)/145);
    if (driver.timingStartedAt==null && forecast.time<horizon)
      forecast.step(horizon-forecast.time+.025);
    if (driver.timingStartedAt==null) return null;
    const left = driver.timingStartedAt - race.time;
    if (!(left > 0 && left <= COUNTDOWN_SECONDS)) return null;
    const beats=left/DIGIT_SECONDS, digit=Math.ceil(beats);
    return {label:String(digit),progress:digit-beats};
  }

  function sample(race,car) {
    if ((!car.flyingStart && car.entry?.timing.format !== 'T13') || car.finished || car.dnf) return null;
    return countdown(race,car);
  }

  // A short compression and one damped rebound. The camera trails the sprung
  // mass. Compute both from race time so a pause or camera switch cannot replay it.
  function motion(race,car) {
    const shift=car.entry?.kickdown;
    if (!shift || car.finished || car.dnf) return null;
    const age=race.time-(shift.pullAt??shift.startedAt??shift.at);
    // The shift time (tick + dt) and the race clock can differ by a few ulps.
    const elapsed=race.time-(shift.pullAt??shift.at);
    if (!(elapsed>=-1e-9 && elapsed<1.55)) return null;
    const since=Math.max(0,elapsed);
    // Consecutive ratio changes are one pull. Hold the camera back between
    // shifts and let each engagement add a smaller suspension deflection.
    const ease=x=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
    const intensity=shift.pullStrength ?? (shift.preselected ? .65 : 1);
    const hold=ease(age/.23)*(1-ease((since-.66)/.63));
    const bump=Math.sin(Math.PI*Math.min(1,since/.46))**2;
    const rebound=Math.sin(Math.PI*ease((since-1.07)/.48))**2;
    const load=.65*hold+.35*bump-.12*rebound;
    const pitch=load*intensity*Math.min(.027,.069/(car.wheelbaseM||2.7));
    const lag=ease(age/.46)*(1-ease((since-.66)/.89))*intensity;
    return {lag,cos:Math.cos(pitch),sin:Math.sin(pitch),heave:-.009*load*intensity};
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

  function draw(ctx,width,height,cue,reduced) {
    if (!cue) return;
    ctx.save();
    // One low-opacity wash on each beat, including the actual beam crossing.
    // Fade on the race clock so stepping or pausing never restarts the flash.
    const age=cue.progress*(cue.label==='GO'?GO_SECONDS:DIGIT_SECONDS);
    if (!reduced && age<.34) {
      ctx.fillStyle=cue.label==='GO'?'#e1ffeb':'#fff';
      ctx.globalAlpha=.115*(1-age/.34)**2;
      ctx.fillRect(0,0,width,height);
    }
    drawSignal(ctx,width,height,cue,reduced);
    ctx.restore();
  }

  const api=Object.freeze({sample,motion,draw});
  root.NordschleifeStartCues=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
