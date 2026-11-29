/* An entirely local, vector-drawn room. Animation never advances the simulation. */
(function (root) {
  'use strict';
  let canvas, context, state, active = 'rest', elapsed = 0, lastFrame = 0, frame;
  const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };
  const colors = { ink: '#394c43', wood: '#b98a5f', woodLight: '#d8b587', leaf: '#71885b', wall: '#ece8d7' };
  // These are illustration choices only. Family appearance never changes game state.
  const avatarStyles = {
    woman: { hair: 'long-soft', top: '#b57879', trim: '#e7ccae' },
    man: { hair: 'short-swept', top: '#bd8059', trim: '#edd9b3' },
    other: { hair: 'side-wave', top: '#668f89', trim: '#e1c39a' },
    unspecified: { hair: 'rounded-crop', top: '#8d9776', trim: '#efdfbd' }
  };
  const OPTIONS = Object.freeze({
    faceShape:['round','oval','square','heart','long'],
    hairStyle:['long-soft','short-swept','side-wave','rounded-crop','curly','bob','ponytail','buzz','bun','braids'],
    hairColor:['espresso','chestnut','honey','slate','silver'],
    skinTone:['ivory','warm','tan','deep'],
    outfitPalette:['moss','terracotta','indigo','rose','mustard','teal'],
    palette:['oat','sage','rose','sky','clay','lavender'],layout:['window-left','window-right','wide-window'],
    decor:['plants','books','art','music'],windowView:['skyline','hills','garden','river']
  });
  const GENDER_HAIR_STYLES = Object.freeze({
    man:Object.freeze(['short-swept','side-wave','rounded-crop','curly','buzz']),
    woman:Object.freeze(['long-soft','bob','ponytail','bun','braids'])
  });
  const hairColors={espresso:'#423b34',chestnut:'#79513b',honey:'#b58b4d',slate:'#595f67',silver:'#a4a69d'};
  // Keep the saved palette keys and seeded choices; only the drawing colors change.
  // Four close shades range from light beige to a slightly sun-tanned warm tone.
  const skinColors={ivory:{face:'#f2d5b7',limb:'#eac8a8',blush:'#dfa899'},warm:{face:'#e8c5a1',limb:'#dfb891',blush:'#d69b86'},tan:{face:'#ddb58c',limb:'#d3a77d',blush:'#ca9078'},deep:{face:'#d0a179',limb:'#c5936b',blush:'#be826b'}};
  const outfitColors={moss:{top:'#7f916b',trim:'#e5d5ab'},terracotta:{top:'#bc7959',trim:'#f0d6ac'},indigo:{top:'#687995',trim:'#d3d8c3'},rose:{top:'#b67d86',trim:'#f1d4bb'},mustard:{top:'#bb994e',trim:'#f0e2be'},teal:{top:'#5f918b',trim:'#e5d2ab'}};
  const roomPalettes={
    oat:{wall:'#ece8d7',floor:'#d4c49f',floorLine:'#c7b790',trim:'#c0b38e',sofa:'#b7c2a7',sofaDark:'#9eae93',cushion:'#c8d0b3',accent:'#deb786',rug:'#b8c0a1',rugInner:'#c7cbb0',curtain:'#c6cfb7',curtainLine:'#b8c4a8'},
    sage:{wall:'#dde4d6',floor:'#c9bea2',floorLine:'#b9ad91',trim:'#adae91',sofa:'#8da997',sofaDark:'#718d7e',cushion:'#b1c3a9',accent:'#dfc58f',rug:'#b6bc94',rugInner:'#cbd0ab',curtain:'#9db7a0',curtainLine:'#87a58f'},
    rose:{wall:'#eddfd8',floor:'#d5baa1',floorLine:'#c5a98f',trim:'#bca38c',sofa:'#bf999b',sofaDark:'#a87f83',cushion:'#d7b3aa',accent:'#deb56f',rug:'#c6b3a2',rugInner:'#dbc6b2',curtain:'#d5b4ad',curtainLine:'#c69d97'},
    sky:{wall:'#dfe8e9',floor:'#c8bc9f',floorLine:'#b7aa8e',trim:'#acaa94',sofa:'#93afba',sofaDark:'#7b96a3',cushion:'#bdcdd0',accent:'#d9b984',rug:'#a8bcb4',rugInner:'#c1cec1',curtain:'#afc7d0',curtainLine:'#97b2bf'},
    clay:{wall:'#e8d9c8',floor:'#c7a786',floorLine:'#b89776',trim:'#ab8e70',sofa:'#ba9072',sofaDark:'#a0785d',cushion:'#d1ad86',accent:'#91a485',rug:'#b8b68d',rugInner:'#cecca5',curtain:'#c5b590',curtainLine:'#b2a27c'},
    lavender:{wall:'#e4e0e9',floor:'#cec0ad',floorLine:'#beae9a',trim:'#b5a799',sofa:'#aaa0bb',sofaDark:'#91859f',cushion:'#c4b9cf',accent:'#d4bb82',rug:'#b8bba9',rugInner:'#d0d0bd',curtain:'#c5bdd4',curtainLine:'#aea3c0'}
  };
  const childScales = { toddler: .23, preschool: .34, school: .44, teen: .53, adult: .88 };
  const parentingAges={baby_feed:[0,2],baby_change:[0,2],baby_sleep:[0,2],preschool_hygiene:[3,6],preschool_play:[3,6],preschool_ready:[3,6],school_homework:[7,12],school_reading:[7,12],school_tidy:[7,12]};
  const outingActivities=['motorbike_tour','domestic_trip','golf_round','circuit_drive'];
  const childStage = age => age <= 2 ? 'toddler' : age <= 6 ? 'preschool' : age <= 12 ? 'school' : age <= 17 ? 'teen' : 'adult';
  function genderKey(value) { return value === 'female' ? 'woman' : value === 'male' ? 'man' : value === 'nonbinary' ? 'other' : Object.hasOwn(avatarStyles, value) ? value : 'unspecified'; }
  function displayHairStyle(gender, hairStyle) {
    const choices=GENDER_HAIR_STYLES[gender];
    if(!choices||choices.includes(hairStyle))return hairStyle;
    const previous=GENDER_HAIR_STYLES[gender==='man'?'woman':'man'].indexOf(hairStyle);
    return choices[previous]||avatarStyles[gender].hair;
  }
  function normalizedOptions(raw, keys, defaults) { return Object.fromEntries(keys.map(key=>[key,OPTIONS[key].includes(raw?.[key])?raw[key]:defaults[key]])); }
  function appearance(config) {
    const gender=genderKey(config?.gender), legacy={gender,...avatarStyles[gender],hairColor:Number(config?.age||32)>=55?'#8a8c7e':'#574a3b'};
    if(!config?.appearance)return legacy;
    const options=normalizedOptions(config.appearance,['faceShape','hairStyle','hairColor','skinTone','outfitPalette'],{faceShape:'oval',hairStyle:avatarStyles[gender].hair,hairColor:Number(config.age||32)>=55?'silver':'espresso',skinTone:'warm',outfitPalette:'terracotta'});
    // Older saves sampled hair independently of gender. Adapt only this fresh
    // drawing description so a setting change never rewrites the saved life.
    options.hairStyle=displayHairStyle(gender,options.hairStyle);
    return {...legacy,...outfitColors[options.outfitPalette],faceShape:options.faceShape,hairStyle:options.hairStyle,hair:options.hairStyle,hairColor:hairColors[options.hairColor],skinTone:options.skinTone,skin:skinColors[options.skinTone],outfitPalette:options.outfitPalette,options};
  }
  // A separate pure visual hash; never consumes or writes either simulation RNG stream.
  function visualHash(seed,key) { let value=(Number(seed)>>>0)^2166136261;for(const char of key)value=Math.imul(value^char.charCodeAt(0),16777619)>>>0;return value; }
  function memberAppearance(config,id,gender='unspecified') {
    const seed=config.generationSeed??config.seed??0;
    const raw=Object.fromEntries(['faceShape','hairStyle','hairColor','skinTone','outfitPalette'].map(key=>[key,OPTIONS[key][visualHash(seed,id+':'+key)%OPTIONS[key].length]]));
    // A shared drawing palette makes a family visually coherent. It is a visual
    // convention, not a claim about ancestry, ethnicity or biological parentage.
    if(id.startsWith('child-'))raw.skinTone=appearance(config).skinTone;
    return appearance({...config,gender,appearance:raw});
  }
  function homeStyle(config={}) {
    const legacy=!config.homeStyle;
    const values=normalizedOptions(config.homeStyle,['palette','layout','decor','windowView'],{palette:'oat',layout:'window-left',decor:'plants',windowView:config.region==='rural'?'hills':config.region==='town'?'garden':'skyline'});
    const mirrored=values.layout==='window-right';
    const furniture=[{id:'sofa',left:64,top:330,right:267,bottom:439},{id:'table',left:503,top:348,right:654,bottom:443},{id:'plant-or-instrument',left:!legacy&&values.decor==='music'?671:679,top:!legacy&&values.decor==='music'?250:264,right:731,bottom:426},{id:'toys',left:99,top:437,right:137,bottom:475},{id:'shoes',left:674,top:459,right:732,bottom:471}].map(box=>mirrored?{...box,left:760-box.right,right:760-box.left}:box);
    return {legacy,...values,colors:roomPalettes[values.palette],mirrored,furnitureBounds:furniture};
  }
  function bounds(person) { if(person.pose==='crawl')return {left:person.x-60*person.scale,top:person.y-52*person.scale,right:person.x+60*person.scale,bottom:person.y+26*person.scale};const reach=person.activity==='draw'?72:48, high=person.appearance.options?93:74;return {left:person.x-(person.facing===-1?reach:48)*person.scale,top:person.y-high*person.scale,right:person.x+(person.facing===-1?48:reach)*person.scale,bottom:person.y+112*person.scale}; }
  function familyLayout(config = {}, activity = 'rest', lifeState = {}) {
    const number = Number(config.children), children = Number.isFinite(number) ? Math.max(0, Math.min(6, Math.floor(number))) : 0;
    const maritalStatus = ['single','married','divorced','widowed','unspecified'].includes(config.maritalStatus) ? config.maritalStatus : 'unspecified';
    const ageStage = Object.hasOwn(childScales, config.childAge) ? config.childAge : 'preschool';
    const player = { id: 'player', kind: 'player', name: config.personaName || '나', x: activity === 'rest' ? 165 : 397, y: activity === 'rest' ? 326 : children ? 329 : 360, scale: 1, activity, appearance: appearance(config) };
    player.bounds = bounds(player);
    // The game's spouse illustration uses the other gender; this is display-only.
    const spouseGender=player.appearance.gender==='man'?'woman':player.appearance.gender==='woman'?'man':'unspecified';
    const spouse = maritalStatus === 'married' ? { id: 'spouse', kind: 'spouse', name: '배우자', x: activity === 'rest' ? 327 : 306, y: children ? 329 : 350, scale: .82, activity: 'companion', appearance: config.appearance ? memberAppearance(config,'spouse',spouseGender) : { gender: spouseGender, hair: spouseGender==='unspecified'?'side-wave':avatarStyles[spouseGender].hair, hairColor: Number(config.age || 32) >= 55 ? '#85897c' : '#645546', top: '#7c927d', trim: '#dfc89f' } } : null;
    if (spouse) spouse.bounds = bounds(spouse);
    const palette = ['#d0a15f', '#8fa8a3', '#bc8582', '#a0ad7f', '#b796b1', '#84a3b5'];
    const profiles = Array.isArray(config.childProfiles) && config.childProfiles.length === children ? config.childProfiles : null;
    const hasAdult=profiles?profiles.some(profile=>profile.age>=18):ageStage==='adult';
    const awayChildren = [];
    const childFigures = Array.from({ length: children }, (_, index) => {
      const profile=profiles?.[index],stage=profile?childStage(profile.age):ageStage;
      const modern=!!profile||!!config.appearance||['adult','toddler'].includes(stage);
      const crawling=profile?profile.age<=1:stage==='toddler';
      const scale = crawling ? .6 : modern ? {toddler:.22,preschool:.32,school:.4,teen:.48,adult:.88}[stage] : childScales[stage];
      const onLeave=profile?.militaryStatus==='serving'&&lifeState.flags?.militaryChildIndex===index&&!!lifeState.flags?.militaryLeaveUntil&&lifeState.flags.militaryLeaveUntil>=(lifeState.date||'2026-01-01');
      const age=profile?.age??{toddler:1,preschool:4,school:9,teen:15,adult:22}[stage],parenting=parentingAges[activity];
      const participating=!!parenting&&age>=parenting[0]&&age<=parenting[1];
      const memberStyle=config.appearance?memberAppearance(config,'child-'+(index+1),profile?.gender):{gender:'unspecified',hair:index%2?'side-wave':'rounded-crop',hairColor:index%2?'#695342':'#55483c',top:palette[index],trim:'#f1ddba'};
      if(profile){memberStyle.gender=genderKey(profile.gender);if(!config.appearance)memberStyle.hair=avatarStyles[memberStyle.gender].hair;}
      if(onLeave){memberStyle.top='#71816a';memberStyle.trim='#c6c6a0';}
      const child = { id: 'child-' + (index + 1), kind: 'child', name: '자녀 ' + (index + 1), ageStage:stage, ...(profile?{age:profile.age,gender:profile.gender,militaryStatus:profile.militaryStatus,onLeave}:{}), x: (hasAdult?400:397) + (index - (children - 1) / 2) * (hasAdult?88:74), y: (stage==='adult'?546:542) - (crawling?26:112) * scale, scale, ...(crawling?{pose:'crawl'}:{}),
        activity: onLeave?'child-leave':stage==='adult'?'child-adult':crawling?'child-crawl':participating?activity:stage==='toddler'?'child-toddler':activity === 'care' || stage !== 'preschool' ? 'child-book' : 'child-play',
        ...(participating?{parentingActivity:activity}:{}),
        appearance:memberStyle };
      if(profile?.militaryStatus==='serving'&&!onLeave){awayChildren.push({id:child.id,name:child.name,age:profile.age,gender:profile.gender,militaryStatus:'serving',reason:'군 복무 중',onLeave:false});return null;}
      child.bounds = bounds(child); return child;
    }).filter(Boolean);
    // Grown children stand in the foreground. Move the parents farther into the room
    // so all silhouettes stay separate, including a household with six adult children.
    if(childFigures.some(child=>child.ageStage==='adult'))for(const parent of [player,...(spouse?[spouse]:[])]){
      const inFront=childFigures.filter(child=>parent.bounds.left<child.bounds.right&&parent.bounds.right>child.bounds.left&&parent.bounds.bottom>child.bounds.top);
      if(inFront.length){parent.y=Math.min(parent.y,Math.min(...inFront.map(child=>child.bounds.top))-112*parent.scale-8);parent.bounds=bounds(parent);}
    }
    if(lifeState.healthEpisode?.subject==='self')player.ill=true;
    if(lifeState.flags?.recoveryUntil>=(lifeState.date||'2026-01-01'))player.recovering=lifeState.flags.recoveryCause||'low_condition_week';
    if(lifeState.healthEpisode?.subject==='child'){const child=childFigures.find(p=>p.id==='child-'+(lifeState.healthEpisode.childIndex+1));if(child)child.ill=true;}
    if(homeStyle(config).mirrored)for(const person of [player,...(spouse?[spouse]:[]),...childFigures]){person.x=760-person.x;person.facing=-1;person.bounds=bounds(person);}
    return { player, spouse, children: childFigures, awayChildren, maritalStatus, childAge: children ? ageStage : 'none', childCount: children, visibleChildCount:childFigures.length, personCount: 1 + childFigures.length + (spouse ? 1 : 0) };
  }
  function shape(x, y, w, h, color, radius = 0) { const c = context; c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, radius); c.fill(); }
  function ellipse(x, y, rx, ry, color, rotation = 0) { context.fillStyle = color; context.beginPath(); context.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2); context.fill(); }
  function line(points, color, width = 2) { context.strokeStyle = color; context.lineWidth = width; context.lineCap = 'round'; context.lineJoin = 'round'; context.beginPath(); points.forEach((p, i) => i ? context.lineTo(...p) : context.moveTo(...p)); context.stroke(); }
  function text(value, x, y, size = 14, color = colors.ink, font = 'sans-serif') { context.fillStyle = color; context.font = `${size}px ${font}`; context.fillText(value, x, y); }
  // Curved silhouettes and a few dry-brush marks stay readable at phone size.
  // All decoration is deterministic: no simulation state or random stream is used.
  function roomLeaf(x, y, angle, length, width, color) {
    const c = context;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(-width, -length * 0.4, -width * 0.65, -length * 0.8, 0, -length);
    c.bezierCurveTo(width * 0.8, -length * 0.7, width, -length * 0.25, 0, 0);
    c.fill();
    line(
      [
        [0, -3],
        [0, -length * 0.78]
      ],
      '#e9e8bf60',
      0.8
    );
    c.restore();
  }
  function plant(x, y, size = 1) {
    const c = context;
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    ellipse(0, 35, 24, 4, '#76664b24');
    line(
      [
        [0, 2],
        [-2, -41],
        [2, -91]
      ],
      '#667856',
      2.5
    );
    const leaves = [
      [-2, -66, -0.78, 32, 10, '#738e68'],
      [1, -76, 0.57, 27, 9, '#8b9f72'],
      [-2, -45, -1, 33, 11, '#8ca479'],
      [0, -53, 0.95, 31, 11, '#5f8165'],
      [-1, -26, -0.98, 29, 10, '#68885f'],
      [-1, -35, 0.98, 33, 12, '#91a879'],
      [2, -88, 0.1, 16, 7, '#a6b484']
    ];
    leaves.forEach((values) => roomLeaf(...values));
    c.fillStyle = '#b97b5e';
    c.beginPath();
    c.moveTo(-21, -3);
    c.lineTo(21, -3);
    c.lineTo(16, 29);
    c.quadraticCurveTo(0, 37, -16, 29);
    c.closePath();
    c.fill();
    c.fillStyle = '#cb9271';
    c.beginPath();
    c.moveTo(-18, 0);
    c.lineTo(-4, 1);
    c.lineTo(-4, 31);
    c.quadraticCurveTo(-12, 32, -16, 27);
    c.closePath();
    c.fill();
    ellipse(0, -3, 23, 6, '#d4a17e');
    ellipse(0, -4, 18, 3.4, '#6f6551');
    line(
      [
        [-16, 7],
        [-13, 24]
      ],
      '#dfb493',
      1.2
    );
    line(
      [
        [-10, 31],
        [10, 31]
      ],
      '#9b684f',
      1.2
    );
    c.restore();
  }
  function books(x, y, count = 5) {
    const palette = ['#ac715d', '#6c8a83', '#d5b67e', '#8d9775', '#b59a91', '#778597'];
    for (let i = 0; i < count; i++) {
      const h = 25 + ((i * 7) % 18),
        bx = x + i * 12,
        shade = palette[i % palette.length];
      shape(bx + 1, y - h + 1, 10, h, '#695d4b25', 1);
      shape(bx, y - h, 9, h, shade, 1);
      line(
        [
          [bx + 2, y - h + 3],
          [bx + 2, y - 3]
        ],
        '#fff4d333',
        1
      );
      line(
        [
          [bx + 2, y - 5],
          [bx + 7, y - 5]
        ],
        '#eadbbd',
        1.2
      );
      if (i % 3 !== 1) {
        shape(bx + 2, y - h + 7, 5, 8, '#eee1c6', 0.7);
        line(
          [
            [bx + 3, y - h + 10],
            [bx + 6, y - h + 10]
          ],
          shade,
          0.8
        );
      } else
        line(
          [
            [bx + 4.5, y - h + 8],
            [bx + 4.5, y - 13]
          ],
          '#e4d4b4',
          1.2
        );
    }
  }
  function pottery(x, y, size = 1) {
    const c = context;
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    ellipse(1, 11, 13, 3, '#786b5325');
    c.fillStyle = '#a8b5a3';
    c.beginPath();
    c.moveTo(-8, -15);
    c.bezierCurveTo(-7, -8, -16, -5, -15, 2);
    c.bezierCurveTo(-14, 15, 14, 15, 15, 2);
    c.bezierCurveTo(16, -5, 7, -8, 8, -15);
    c.closePath();
    c.fill();
    c.fillStyle = '#c7d0bc';
    c.beginPath();
    c.moveTo(-7, -12);
    c.bezierCurveTo(-5, -5, -12, -4, -10, 3);
    c.quadraticCurveTo(-9, 8, -4, 9);
    c.bezierCurveTo(-8, 1, -1, -4, -3, -12);
    c.fill();
    ellipse(0, -14, 8.5, 3, '#dce0ca');
    ellipse(0, -14, 5.8, 1.7, '#738676');
    line(
      [
        [-8, 10],
        [8, 10]
      ],
      '#7b927e',
      1
    );
    line(
      [
        [-10, 3],
        [-7, 4]
      ],
      '#e5e5ce',
      1
    );
    c.restore();
  }
  function picture(x, y, w, h, i = 0) {
    const c = context;
    shape(x + 2, y + 3, w, h, '#85715425', 2);
    shape(x, y, w, h, '#b39570', 2);
    shape(x + 2, y + 2, w - 4, h - 4, '#fff8e6', 1);
    c.save();
    c.translate(x + 6, y + 6);
    const iw = w - 12,
      ih = h - 15;
    c.beginPath();
    c.rect(0, 0, iw, ih);
    c.clip();
    shape(0, 0, iw, ih, i % 2 ? '#ead8c4' : '#d6e0d4');
    if (i % 2) {
      ellipse(iw * 0.64, ih * 0.25, iw * 0.2, iw * 0.2, '#f2e6c8');
      line(
        [
          [iw * 0.5, ih * 0.74],
          [iw * 0.45, ih * 0.29]
        ],
        '#728a6b',
        1.5
      );
      roomLeaf(iw * 0.48, ih * 0.54, -0.8, ih * 0.3, iw * 0.18, '#8e9d76');
      roomLeaf(iw * 0.47, ih * 0.43, 0.8, ih * 0.26, iw * 0.16, '#769584');
      shape(iw * 0.32, ih * 0.66, iw * 0.35, ih * 0.36, '#b47b64', iw * 0.08);
    } else {
      ellipse(iw * 0.73, ih * 0.24, iw * 0.14, iw * 0.14, '#e9bc7f');
      c.fillStyle = '#a6b79e';
      c.beginPath();
      c.moveTo(-2, ih * 0.68);
      c.quadraticCurveTo(iw * 0.2, ih * 0.1, iw * 0.65, ih * 0.77);
      c.lineTo(iw, ih);
      c.lineTo(-2, ih);
      c.fill();
      c.fillStyle = '#72918a';
      c.beginPath();
      c.moveTo(-2, ih);
      c.quadraticCurveTo(iw * 0.6, ih * 0.25, iw + 2, ih * 0.72);
      c.lineTo(iw + 2, ih);
      c.fill();
      line(
        [
          [iw * 0.34, ih],
          [iw * 0.54, ih * 0.75],
          [iw * 0.48, ih * 0.65]
        ],
        '#e4dfbd',
        1.5
      );
    }
    c.restore();
    line(
      [
        [x + 4, y + h - 3],
        [x + w - 4, y + h - 3]
      ],
      '#e0d2b6',
      1
    );
  }
  function roomLandscape(month, view, aspect = 1) {
    const c = context,
      winter = month <= 2 || month === 12,
      summer = month >= 6 && month <= 8,
      autumn = month >= 9 && month <= 11;
    const sky = winter ? '#dce5e3' : summer ? '#c9dfdc' : autumn ? '#e4dfca' : '#dce6df',
      far = winter ? '#bfcdd0' : autumn ? '#c4c4a8' : '#b6c9ba',
      near = winter ? '#a9bcb9' : summer ? '#88ab94' : autumn ? '#ada77d' : '#9bb294';
    shape(87, 74, 204, 194, sky);
    shape(87, 146, 204, 122, winter ? '#e4e8de' : autumn ? '#eae0c3' : '#e5e8d4');
    ellipse(245, 112, 24 / aspect, 24, winter ? '#f4efd7' : '#f4d398');
    ellipse(245 - 3 / aspect, 109, 19 / aspect, 18, winter ? '#f8f3df' : '#f7dcab');
    c.fillStyle = '#f8f5e7';
    c.beginPath();
    c.moveTo(91, 127);
    c.bezierCurveTo(105, 122, 111, 123, 118, 120);
    c.bezierCurveTo(120, 107, 142, 104, 152, 117);
    c.bezierCurveTo(166, 112, 180, 118, 183, 126);
    c.quadraticCurveTo(143, 132, 91, 127);
    c.fill();
    line(
      [
        [204, 145],
        [234, 145]
      ],
      '#f7f2df',
      2
    );
    line(
      [
        [104, 154],
        [140, 154]
      ],
      '#f8f3e4',
      2
    );
    c.fillStyle = far;
    c.beginPath();
    c.moveTo(80, 199);
    c.bezierCurveTo(113, 177, 131, 164, 154, 185);
    c.bezierCurveTo(182, 157, 215, 163, 246, 189);
    c.quadraticCurveTo(271, 172, 303, 185);
    c.lineTo(303, 270);
    c.lineTo(80, 270);
    c.fill();
    c.fillStyle = near;
    c.beginPath();
    c.moveTo(80, 233);
    c.bezierCurveTo(124, 188, 163, 205, 193, 221);
    c.bezierCurveTo(230, 184, 273, 197, 305, 211);
    c.lineTo(305, 275);
    c.lineTo(80, 275);
    c.fill();
    if (view === 'skyline') {
      [
        [96, 207, 38, 65, '#c6c4af'],
        [141, 190, 29, 82, '#ddd4bb'],
        [177, 218, 35, 54, '#adb9ad'],
        [216, 204, 45, 69, '#cec6ad']
      ].forEach(([x, y, w, h, color], i) => {
        shape(x + 3, y - 4, w - 6, 5, '#9ba99e');
        shape(x, y, w, h, color);
        shape(x + w - 6, y, 6, h, '#81988830');
        for (let row = 0; row < 3; row++)
          for (let col = 0; col < (i === 1 ? 2 : 3); col++) {
            shape(x + 7 + col * 10, y + 10 + row * 17, 4, 7, row === 2 && col === 1 ? '#e6d19b' : '#849c934d', 0.5);
            line(
              [
                [x + 6 + col * 10, y + 18 + row * 17],
                [x + 12 + col * 10, y + 18 + row * 17]
              ],
              '#f0e6ce',
              0.8
            );
          }
      });
      line(
        [
          [88, 256],
          [292, 256]
        ],
        '#e5dfc7',
        3
      );
    } else if (view === 'hills') {
      c.fillStyle = winter ? '#e1e5d7' : '#bac297';
      c.beginPath();
      c.moveTo(80, 266);
      c.quadraticCurveTo(177, 223, 299, 250);
      c.lineTo(299, 274);
      c.lineTo(80, 274);
      c.fill();
      shape(131, 233, 36, 27, '#e6d6b7', 1);
      shape(139, 243, 8, 17, '#9ca89b', 1);
      shape(153, 241, 8, 8, '#8b9c90', 1);
      c.fillStyle = '#858e7d';
      c.beginPath();
      c.moveTo(125, 234);
      c.quadraticCurveTo(148, 228, 151, 220);
      c.quadraticCurveTo(160, 229, 174, 234);
      c.closePath();
      c.fill();
      line(
        [
          [126, 236],
          [173, 236]
        ],
        '#6b8074',
        2
      );
      line(
        [
          [115, 267],
          [164, 260],
          [204, 261]
        ],
        '#e8dbb8',
        5
      );
    } else if (view === 'river') {
      shape(87, 225, 204, 45, winter ? '#b8cfd0' : '#9ebfc0');
      c.fillStyle = '#d9dac0';
      c.beginPath();
      c.moveTo(87, 222);
      c.quadraticCurveTo(150, 239, 209, 228);
      c.lineTo(209, 233);
      c.quadraticCurveTo(148, 244, 87, 230);
      c.fill();
      line(
        [
          [97, 239],
          [139, 239]
        ],
        '#e6e8d7',
        2
      );
      line(
        [
          [161, 249],
          [214, 249]
        ],
        '#d7e1d2',
        2
      );
      line(
        [
          [228, 260],
          [275, 260]
        ],
        '#d7e1d2',
        2
      );
      line(
        [
          [116, 219],
          [206, 219]
        ],
        '#858f7d',
        3
      );
      [127, 149, 171, 193].forEach((x) =>
        line(
          [
            [x, 220],
            [x, 231]
          ],
          '#8f9c8c',
          2
        )
      );
      line(
        [
          [116, 215],
          [206, 215]
        ],
        '#c7ccb2',
        1.5
      );
    } else {
      shape(87, 239, 204, 30, winter ? '#e8e9d9' : '#b8c298');
      c.fillStyle = '#e8dbc0';
      c.beginPath();
      c.moveTo(169, 271);
      c.quadraticCurveTo(197, 244, 152, 233);
      c.lineTo(164, 233);
      c.quadraticCurveTo(220, 247, 201, 271);
      c.fill();
      line(
        [
          [94, 232],
          [279, 232]
        ],
        '#dad3b6',
        4
      );
      for (let x = 102; x < 284; x += 18) shape(x, 222, 4, 24, '#e4ddc4', 1);
      [
        [111, 238, 21],
        [251, 242, 29],
        [219, 221, 17]
      ].forEach(([x, y, r], i) => {
        ellipse(x, y, r, r * 0.7, winter ? '#bdc8b5' : autumn ? (i % 2 ? '#c3a471' : '#af9d6f') : '#90aa81');
        if (!winter) for (let j = 0; j < 3; j++) ellipse(x - 8 + j * 7, y - 4 - (j % 2) * 6, 2.5, 3, autumn ? '#dfbc82' : '#e6c6b4');
      });
    }
    // The near branch frames the view, leaving the distant neighborhood open.
    line(
      [
        [284, 277],
        [273, 221],
        [270, 174],
        [251, 146]
      ],
      '#8c9273',
      4
    );
    line(
      [
        [272, 207],
        [292, 179]
      ],
      '#8c9273',
      2.4
    );
    line(
      [
        [267, 171],
        [240, 163]
      ],
      '#8c9273',
      2
    );
    if (winter) {
      line(
        [
          [252, 146],
          [268, 168]
        ],
        '#f8f3e1',
        2
      );
      line(
        [
          [273, 207],
          [290, 181]
        ],
        '#f8f3e1',
        2
      );
    } else {
      const leaves = autumn
        ? ['#c3a16a', '#d7b377', '#ac9c70']
        : summer
          ? ['#87a37e', '#a1b58a', '#789b7c']
          : ['#a1b18a', '#c2c89e', '#8da57e'];
      [
        [247, 152, 19, 25, -0.55],
        [272, 157, 20, 27, 0.4],
        [291, 184, 17, 23, 0.6],
        [254, 181, 18, 19, -0.65],
        [282, 214, 18, 22, 0.5]
      ].forEach(([x, y, rx, ry, a], i) => {
        ellipse(x, y, rx, ry, leaves[i % 3], a);
        line(
          [
            [x - 3, y + 9],
            [x + 1, y - 10]
          ],
          '#f0e8bc35',
          1
        );
      });
      if (!summer && !autumn)
        [
          [236, 143],
          [252, 136],
          [262, 151],
          [239, 166],
          [281, 172]
        ].forEach(([x, y]) => {
          ellipse(x, y, 5, 4, '#edc9bd');
          ellipse(x + 3, y - 3, 3, 3, '#f4dfcc');
        });
    }
    if (winter)
      for (let i = 0; i < 13; i++)
        ellipse(
          101 + i * 15,
          89 + ((i * 37 + (reduced.matches ? 0 : elapsed * 0.008)) % 165),
          i % 3 === 0 ? 2 : 1.2,
          i % 3 === 0 ? 2 : 1.2,
          '#fffcf0'
        );
    else if (autumn)
      [
        [110, 254],
        [155, 265],
        [234, 254]
      ].forEach(([x, y], i) => ellipse(x, y, 3, 1.4, i % 2 ? '#bb8d5d' : '#d4b477', -0.4));
  }
  function drawWindow(month, room) {
    const c = context;
    shape(77, 67, 226, 218, '#998b7029', 6);
    shape(78, 65, 222, 213, '#b6a083', 4);
    shape(83, 69, 212, 204, '#ecdfc5', 2);
    shape(87, 74, 204, 194, '#b5c7bd');
    c.save();
    c.beginPath();
    c.rect(87, 74, 204, 194);
    c.clip();
    const view = room.legacy
      ? state?.config?.region === 'rural'
        ? 'hills'
        : state?.config?.region === 'town'
          ? 'garden'
          : 'skyline'
      : room.windowView;
    roomLandscape(month, view, !room.legacy && room.layout === 'wide-window' ? 1.65 / 0.9 : 1);
    // Sparse translucent streaks suggest glass without flattening the view.
    line(
      [
        [98, 88],
        [98, 148]
      ],
      '#fff9e936',
      3
    );
    line(
      [
        [109, 88],
        [109, 108]
      ],
      '#fff9e94a',
      1.4
    );
    c.restore();
    shape(185, 73, 8, 195, '#b9ac91');
    shape(185, 73, 5, 195, '#f1e7d1');
    shape(87, 164, 204, 8, '#c8b99c');
    shape(87, 164, 204, 5, '#f3e9d2');
    line(
      [
        [89, 267],
        [289, 267]
      ],
      '#9b947e',
      2
    );
    shape(180, 211, 3, 16, '#8e957f', 1);
    shape(194, 211, 3, 16, '#8e957f', 1);
    shape(73, 276, 236, 13, '#8e795d20', 3);
    shape(71, 273, 236, 11, '#c8b18d', 2);
    shape(71, 273, 236, 4, '#e2d1b0', 1);
    line(
      [
        [78, 282],
        [299, 282]
      ],
      '#ac936f',
      1
    );
    shape(57, 52, 266, 5, '#9b8365', 3);
    ellipse(57, 54, 5, 5, '#b49b75');
    ellipse(323, 54, 5, 5, '#b49b75');
    for (const right of [false, true]) {
      const x = right ? 283 : 65;
      c.fillStyle = room.colors.curtain;
      c.beginPath();
      c.moveTo(x, 59);
      c.lineTo(x + 32, 59);
      c.bezierCurveTo(x + 25, 121, x + 27, 178, x + 33, 261);
      c.quadraticCurveTo(x + 18, 269, x - 1, 261);
      c.bezierCurveTo(x + 5, 185, x + 1, 112, x, 59);
      c.fill();
      [7, 17, 26].forEach((dx, i) => {
        c.strokeStyle = i === 1 ? '#fff8de5c' : room.colors.curtainLine;
        c.lineWidth = i === 1 ? 3 : 1.3;
        c.beginPath();
        c.moveTo(x + dx, 64);
        c.bezierCurveTo(x + dx - 3, 126, x + dx - 1, 190, x + dx + 1, 258);
        c.stroke();
      });
      [7, 18, 29].forEach((dx) => {
        c.strokeStyle = '#dfd2ad';
        c.lineWidth = 1.2;
        c.beginPath();
        c.ellipse(x + dx, 57, 3, 5, 0, 0, Math.PI * 2);
        c.stroke();
      });
    }
  }
  function windowView(month, room) {
    if (!room.legacy && room.layout === 'wide-window') {
      context.save();
      context.translate(-15, 10);
      context.scale(1.65, 0.9);
      drawWindow(month, room);
      context.restore();
    } else drawWindow(month, room);
  }
  function decor(room) {
    if (room.legacy) return;
    if (room.decor === 'plants') {
      const x = room.layout === 'wide-window' ? 713 : 430;
      line(
        [
          [x, 21],
          [x, 64]
        ],
        '#aa9573',
        1.3
      );
      line(
        [
          [x, 61],
          [x - 15, 116],
          [x + 15, 116],
          [x, 61]
        ],
        '#baa482',
        1.2
      );
      plant(x, 105, 0.48);
      ellipse(x, 123, 13, 3, '#af9270');
      plant(530, 280, 0.4);
      if (room.layout !== 'wide-window') {
        shape(365, 184, 103, 5, '#b8a27f', 2);
        plant(389, 171, 0.33);
        pottery(442, 177, 0.65);
        line(
          [
            [374, 189],
            [374, 201]
          ],
          '#b5a385',
          2
        );
      }
    } else if (room.decor === 'books') {
      shape(530, 69, 164, 240, '#87715720', 4);
      shape(529, 67, 164, 240, '#bea584', 3);
      shape(536, 73, 150, 226, '#ddccb0', 2);
      shape(537, 75, 4, 222, '#a9927252');
      books(548, 109, 8);
      books(548, 201, 4);
      picture(607, 145, 40, 53, 1);
      pottery(669, 188, 0.8);
      books(600, 294, 6);
      shape(548, 282, 39, 8, '#8c9f90', 1);
      shape(546, 291, 43, 5, '#c39375', 1);
      line(
        [
          [551, 285],
          [582, 285]
        ],
        '#dce0c4',
        1
      );
      plant(564, 271, 0.3);
      for (let y = 109; y <= 294; y += 92) {
        shape(534, y, 154, 7, '#b29673', 1);
        line(
          [
            [538, y + 1],
            [684, y + 1]
          ],
          '#deceb0',
          1
        );
      }
    } else if (room.decor === 'art') {
      if (room.layout === 'wide-window') {
        picture(541, 122, 57, 67, 0);
        picture(613, 220, 55, 66, 1);
      } else {
        picture(339, 170, 65, 78, 0);
        picture(419, 127, 62, 73, 1);
        line(
          [
            [355, 163],
            [372, 148],
            [389, 163]
          ],
          '#b5a184',
          1
        );
        picture(420, 213, 36, 44, 2);
      }
      ellipse(603, 286, 24, 8, '#c9aa7b');
      ellipse(591, 284, 4, 3, '#ac7465');
      ellipse(603, 282, 4, 3, '#829b84');
      ellipse(613, 285, 4, 3, '#d8be81');
      line(
        [
          [607, 275],
          [622, 254]
        ],
        '#8d9472',
        2
      );
      line(
        [
          [621, 255],
          [625, 250]
        ],
        '#a37c60',
        3
      );
    } else if (room.decor === 'music') {
      ellipse(702, 413, 27, 5, '#8b785633');
      ellipse(699, 376, 28, 35, '#b38b58', -0.18);
      ellipse(697, 352, 23, 26, '#ceac76', -0.18);
      ellipse(699, 377, 23, 29, '#d9b57c', -0.18);
      shape(700, 265, 10, 97, '#8d7053', 3);
      shape(697, 250, 16, 25, '#b19368', 4);
      ellipse(699, 356, 11, 11, '#e0bf89');
      ellipse(699, 356, 8, 8, '#6c6652');
      shape(689, 387, 20, 4, '#8f7958', 1);
      [701, 704, 707].forEach((x) =>
        line(
          [
            [x, 263],
            [x - 3, 390]
          ],
          '#ead9ad',
          0.6
        )
      );
      for (let y = 279; y < 340; y += 12)
        line(
          [
            [700, y],
            [710, y]
          ],
          '#d1b790',
          0.6
        );
      [254, 262].forEach((y) => {
        ellipse(695, y, 2, 2, '#b0ac95');
        ellipse(715, y, 2, 2, '#b0ac95');
      });
      shape(548, 170, 66, 26, '#758e81', 4);
      shape(554, 175, 24, 15, '#d6c8a5', 2);
      for (let x = 558; x < 576; x += 4)
        line(
          [
            [x, 178],
            [x, 187]
          ],
          '#9b9d82',
          0.7
        );
      ellipse(601, 183, 7, 7, '#c7caae');
      ellipse(601, 183, 2, 2, '#7c8976');
      line(
        [
          [582, 176],
          [593, 176]
        ],
        '#e3dbbd',
        1
      );
      line(
        [
          [562, 169],
          [581, 145]
        ],
        '#a79d82',
        1.5
      );
    }
  }
  // Soft pigment shapes and restrained warm pencil edges belong to the figures
  // only; all coordinates still use the existing calibrated portrait bounds.
  function figurePaint(path, fill, stroke = '#694f413d', width = 1.15) {
    const c = context;
    c.beginPath();
    path(c);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.lineJoin = 'round';
      c.stroke();
    }
  }
  function figureStroke(path, color = '#695044', width = 1.4) {
    const c = context;
    c.beginPath();
    path(c);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.stroke();
  }
  function hair(style, color, behind) {
    const c = context;
    c.fillStyle = color;
    if (behind) {
      if (style === 'long-soft')
        figurePaint((p) => {
          p.moveTo(-26, -51);
          p.bezierCurveTo(-35, -35, -25, -5, -36, 10);
          p.quadraticCurveTo(-22, 21, -13, 6);
          p.lineTo(15, 6);
          p.quadraticCurveTo(27, 18, 36, 6);
          p.bezierCurveTo(26, -12, 34, -35, 25, -53);
        }, color);
      if (style === 'bob')
        figurePaint((p) => {
          p.moveTo(-27, -53);
          p.bezierCurveTo(-34, -33, -32, -7, -28, 0);
          p.quadraticCurveTo(-17, 5, -13, -4);
          p.lineTo(17, -4);
          p.quadraticCurveTo(28, 4, 32, -4);
          p.bezierCurveTo(28, -25, 35, -41, 25, -55);
        }, color);
      if (style === 'ponytail') {
        figurePaint((p) => {
          p.moveTo(24, -52);
          p.bezierCurveTo(48, -57, 44, -34, 36, -17);
          p.quadraticCurveTo(32, -5, 43, 3);
          p.bezierCurveTo(19, 7, 21, -21, 26, -37);
        }, color);
        figureStroke(
          (p) => {
            p.moveTo(31, -45);
            p.bezierCurveTo(39, -25, 25, -13, 34, -1);
          },
          '#e3c29a40',
          2
        );
        line(
          [
            [25, -47],
            [33, -48]
          ],
          '#c49a75',
          3
        );
      }
      if (style === 'bun') {
        figurePaint((p) => {
          p.moveTo(-4, -69);
          p.bezierCurveTo(-19, -84, 7, -95, 20, -82);
          p.quadraticCurveTo(28, -68, 12, -65);
        }, color);
        figureStroke(
          (p) => {
            p.moveTo(-2, -77);
            p.quadraticCurveTo(13, -91, 17, -77);
            p.quadraticCurveTo(14, -71, 5, -73);
          },
          '#e3c29a45',
          1.7
        );
      }
      if (style === 'braids')
        for (const x of [-28, 28]) {
          for (let i = 0; i < 5; i++) ellipse(x + (i % 2 ? 2 : -1), -34 + i * 10, 6.5, 8, color, (i % 2 ? 1 : -1) * 0.35);
          line(
            [
              [x - 5, 8],
              [x + 5, 8]
            ],
            '#cfb084',
            3
          );
          line(
            [
              [x - 1, 12],
              [x - 3, 18]
            ],
            color,
            4
          );
        }
      if (style === 'curly')
        for (let i = 0; i < 8; i++) {
          const angle = Math.PI + (i * Math.PI) / 7;
          ellipse(Math.cos(angle) * 24, -36 + Math.sin(angle) * 24, 9, 10, color);
        }
      if (['long-soft', 'bob', 'braids'].includes(style))
        for (const side of [-1, 1])
          figureStroke(
            (p) => {
              p.moveTo(side * 28, -32);
              p.bezierCurveTo(side * 31, -21, side * 24, -5, side * 29, 5);
            },
            '#e6c69f24',
            2.4
          );
      return;
    }
    if (style === 'curly') {
      ellipse(0, -55, 25, 13, color);
      for (let i = 0; i < 7; i++) ellipse(-24 + i * 8, -49 - Math.sin((i * Math.PI) / 6) * 14, 8, 9, color);
      for (let i = 0; i < 4; i++)
        figureStroke(
          (p) => {
            p.moveTo(-17 + i * 11, -57);
            p.quadraticCurveTo(-21 + i * 11, -65, -12 + i * 11, -61);
          },
          '#e6c69f3b',
          1.6
        );
      return;
    }
    figurePaint(
      (p) => {
        if (style === 'buzz') {
          p.moveTo(-25, -35);
          p.lineTo(-25, -49);
          p.bezierCurveTo(-25, -66, 23, -68, 25, -48);
          p.lineTo(25, -35);
          p.lineTo(20, -47);
          p.quadraticCurveTo(0, -57, -21, -47);
        } else if (style === 'short-swept') {
          p.moveTo(-25, -30);
          p.bezierCurveTo(-33, -53, -23, -69, 1, -68);
          p.quadraticCurveTo(15, -73, 29, -61);
          p.quadraticCurveTo(33, -45, 24, -31);
          p.lineTo(20, -48);
          p.quadraticCurveTo(4, -41, -13, -50);
          p.quadraticCurveTo(-15, -37, -25, -30);
        } else if (style === 'side-wave') {
          p.moveTo(-26, -31);
          p.quadraticCurveTo(-35, -54, -20, -62);
          p.quadraticCurveTo(-8, -76, 10, -66);
          p.quadraticCurveTo(36, -66, 27, -36);
          p.lineTo(22, -30);
          p.lineTo(19, -47);
          p.bezierCurveTo(5, -33, -12, -40, -18, -46);
        } else if (style === 'long-soft') {
          p.moveTo(-27, -27);
          p.bezierCurveTo(-33, -55, -23, -69, 0, -68);
          p.bezierCurveTo(26, -70, 33, -50, 27, -26);
          p.lineTo(22, -41);
          p.quadraticCurveTo(8, -45, 1, -58);
          p.quadraticCurveTo(-5, -43, -22, -42);
        } else if (style === 'bob') {
          p.moveTo(-28, -25);
          p.lineTo(-29, -47);
          p.bezierCurveTo(-29, -68, 23, -75, 29, -48);
          p.lineTo(28, -25);
          p.lineTo(23, -44);
          p.lineTo(10, -43);
          p.lineTo(2, -51);
          p.lineTo(-3, -43);
          p.lineTo(-23, -44);
        } else if (style === 'braids') {
          p.moveTo(-26, -29);
          p.bezierCurveTo(-33, -59, -17, -69, 0, -67);
          p.bezierCurveTo(18, -69, 33, -54, 26, -29);
          p.lineTo(22, -43);
          p.quadraticCurveTo(8, -46, 0, -57);
          p.quadraticCurveTo(-9, -44, -22, -43);
        } else if (style === 'bun' || style === 'ponytail') {
          p.moveTo(-25, -30);
          p.bezierCurveTo(-33, -57, -19, -69, 1, -66);
          p.bezierCurveTo(24, -67, 32, -50, 25, -30);
          p.lineTo(21, -43);
          p.quadraticCurveTo(6, -51, -5, -55);
          p.quadraticCurveTo(-12, -43, -22, -43);
        } else {
          p.moveTo(-26, -28);
          p.bezierCurveTo(-31, -49, -23, -67, 0, -67);
          p.bezierCurveTo(26, -67, 31, -47, 25, -28);
          p.lineTo(20, -46);
          p.quadraticCurveTo(8, -41, 0, -45);
          p.quadraticCurveTo(-10, -40, -21, -45);
        }
      },
      color,
      '#493a373b',
      1.2
    );
    figureStroke(
      (p) => {
        p.moveTo(-18, -55);
        p.quadraticCurveTo(-3, -67, 15, -58);
      },
      '#efce9c38',
      2.5
    );
    if (style !== 'buzz')
      figureStroke(
        (p) => {
          p.moveTo(-9, -60);
          p.quadraticCurveTo(4, -64, 18, -55);
        },
        '#efce9c22',
        1.5
      );
  }
  function face(style, skin, expression = {}) {
    const c = context,
      kind = style.faceShape || 'oval',
      width = { round: 26, oval: 23, square: 25, heart: 25, long: 21 }[kind] || 23;
    ellipse(-width, -29, 4, 6, skin.limb);
    ellipse(width, -29, 4, 6, skin.limb);
    figurePaint(
      (p) => {
        p.moveTo(0, -61);
        p.bezierCurveTo(width + 5, -62, width + 5, -38, width, -25);
        if (kind === 'square') {
          p.lineTo(width - 3, -12);
          p.quadraticCurveTo(16, -5, 0, -5);
          p.quadraticCurveTo(-16, -5, -width + 3, -12);
          p.lineTo(-width, -25);
        } else {
          const chin = kind === 'heart' ? -3 : kind === 'long' ? -1 : -5;
          p.bezierCurveTo(width - 3, -12, 12, chin, 0, chin);
          p.bezierCurveTo(-12, chin, -width + 3, -12, -width, -25);
        }
        p.bezierCurveTo(-width - 5, -38, -width - 5, -62, 0, -61);
      },
      skin.face,
      '#9b6b513d',
      0.9
    );
    c.save();
    c.globalAlpha = 0.2;
    ellipse(-10, -43, 13, 12, '#fff0d7', -0.25);
    c.globalAlpha = 0.36;
    ellipse(-16, -24, 5, 3, skin.blush, -0.12);
    ellipse(16, -24, 5, 3, skin.blush, 0.12);
    c.restore();
    figureStroke(
      (p) => {
        p.moveTo(1, -30);
        p.quadraticCurveTo(-2, -23, 2, -23);
      },
      '#b17c5b7a',
      1
    );
    const gaze = expression.reading ? 2 : 0,
      ink = '#59483f';
    for (const side of [-1, 1]) {
      figureStroke(
        (p) => {
          p.moveTo(side * 5, -39);
          p.quadraticCurveTo(side * 10, -42, side * 15, -39);
        },
        style.hairColor + 'bf',
        1.6
      );
      if (expression.resting || expression.ill)
        figureStroke(
          (p) => {
            p.moveTo(side * 5, -32);
            p.quadraticCurveTo(side * 10, -29, side * 14, -32);
          },
          ink,
          1.8
        );
      else {
        ellipse(side * 9.5, -31 + gaze, 2, 2.7, ink, 0.06);
        ellipse(side * 9.5 - 0.4, -32 + gaze, 0.65, 0.7, '#f9ead1');
      }
    }
    figureStroke(
      (p) => {
        p.moveTo(-4, -16);
        p.quadraticCurveTo(1, expression.ill ? -17 : -11, 6, -17);
      },
      '#a27058',
      1.5
    );
    if (!expression.ill)
      figureStroke(
        (p) => {
          p.moveTo(-2, -12);
          p.lineTo(3, -12);
        },
        '#fff1d444',
        1.2
      );
  }
  function crawlingChild(person) {
    const c = context,
      style = person.appearance,
      skin = style.skin || { face: '#e4ba8e', limb: '#dba77e', blush: '#d89476' };
    const motion = reduced.matches ? 0 : Math.sin(elapsed / 430),
      drift = reduced.matches ? 0 : Math.sin(elapsed / 1100) * 4;
    c.save();
    c.translate(person.x, person.y);
    c.scale(person.scale * (person.facing || 1), person.scale);
    c.translate(drift, 0);
    ellipse(-2, 21, 43, 4, '#827f6630');
    // Knees and palms stay near the floor; the alternating motion is entirely visual.
    line(
      [
        [-22, -4],
        [-29 - motion * 4, 9],
        [-39 - motion * 3, 17]
      ],
      style.top,
      11
    );
    line(
      [
        [10, -6],
        [14 + motion * 4, 8],
        [24 + motion * 3, 18]
      ],
      skin.limb,
      8
    );
    figurePaint((p) => {
      p.moveTo(-31, -11);
      p.bezierCurveTo(-21, -29, 7, -28, 18, -13);
      p.quadraticCurveTo(20, 1, 3, 6);
      p.quadraticCurveTo(-19, 8, -31, -11);
    }, style.top);
    figureStroke(
      (p) => {
        p.moveTo(-24, -15);
        p.quadraticCurveTo(-7, -22, 8, -14);
      },
      style.trim,
      3
    );
    line(
      [
        [-13, 0],
        [-13 + motion * 4, 12],
        [-23 + motion * 3, 19]
      ],
      style.top,
      11
    );
    ellipse(-26 + motion * 3, 19, 9, 4, skin.limb, 0.1);
    line(
      [
        [16, -4],
        [28 - motion * 4, 9],
        [37 - motion * 3, 18]
      ],
      skin.limb,
      9
    );
    ellipse(39 - motion * 3, 19, 7, 4, skin.face);
    c.save();
    c.translate(27, -25 + motion * 0.8);
    c.rotate(0.12);
    figurePaint(
      (p) => {
        p.moveTo(-17, -6);
        p.bezierCurveTo(-17, -25, 13, -27, 19, -8);
        p.quadraticCurveTo(23, 13, 3, 19);
        p.quadraticCurveTo(-16, 16, -17, -6);
      },
      skin.face,
      '#9b6b5145',
      1
    );
    figurePaint(
      (p) => {
        p.moveTo(-15, -8);
        p.bezierCurveTo(-18, -24, 5, -27, 14, -17);
        p.quadraticCurveTo(1, -23, -4, -12);
        p.quadraticCurveTo(-11, -15, -15, -8);
      },
      style.hairColor,
      null
    );
    figureStroke(
      (p) => {
        p.moveTo(4, -8);
        p.quadraticCurveTo(8, -10, 11, -7);
      },
      style.hairColor,
      1.4
    );
    ellipse(9, -3, 1.7, 2.4, '#59483f');
    ellipse(15, 4, 4, 2.5, skin.blush);
    figureStroke(
      (p) => {
        p.moveTo(10, 10);
        p.quadraticCurveTo(13, 13, 16, 9);
      },
      '#a16c50',
      1.4
    );
    c.restore();
    if (person.ill) {
      shape(15, -39, 25, 6, '#d1ded6', 2);
      line(
        [
          [19, -36],
          [35, -36]
        ],
        '#edf1e5',
        1.5
      );
    }
    c.restore();
  }
  function parentingProps(activity,skin){
    // Show supplies with the existing family figures; never add a second baby.
    line([[-24,11],[-31,35],[-12,44]],skin.limb,11);line([[24,11],[31,35],[12,44]],skin.limb,11);
    if(activity==='baby_feed'){
      shape(-10,22,21,33,'#e6ddc0',5);shape(-8,18,17,6,'#b2c1a1',2);ellipse(1,15,5,5,'#d6bd95');line([[1,31],[7,31]],'#a9bba6',2);line([[1,39],[7,39]],'#a9bba6',2);
    }else if(activity==='baby_change'){
      shape(-25,27,50,30,'#eee4c9',7);shape(-30,29,13,10,'#bbcbb8',3);shape(17,29,13,10,'#bbcbb8',3);line([[-19,40],[-11,51],[12,51],[20,40]],'#c3bb9e',2);ellipse(0,37,4,4,'#d5b577');
    }else if(activity==='baby_sleep'){
      shape(-27,30,54,29,'#b8c5d3',7);line([[-25,39],[25,39]],'#e0dfc3',3);ellipse(0,49,5,5,'#e9d5a6');ellipse(20,21,7,7,'#dec78e');ellipse(23,18,6,6,'#ece8d7');
    }else if(activity==='preschool_hygiene'){
      shape(-22,31,22,25,'#c7d5c2',3);ellipse(-11,31,11,3,'#a1b6a1');line([[16,47],[19,19]],'#d09b75',5);shape(15,15,15,10,'#e5ddc5',2);line([[19,17],[19,22]],'#a7c0b7',2);line([[24,17],[24,22]],'#a7c0b7',2);
    }else if(activity==='preschool_play'){
      shape(-27,39,20,20,'#d7af74',3);shape(-5,39,20,20,'#95b9b1',3);shape(-16,17,20,20,'#c58b80',3);ellipse(-17,49,4,4,'#eee2bb');line([[1,54],[6,44],[11,54]],'#e8e1c7',2);
    }else if(activity==='preschool_ready'){
      line([[-18,35],[-24,20],[-13,15],[0,28]],'#8ca391',4);shape(-18,24,38,36,'#b39c75',6);shape(-12,38,26,17,'#d5c09a',3);line([[-11,29],[12,29]],'#e4d8b8',3);ellipse(3,45,2,2,'#8b8a68');
    }else if(activity==='school_homework'){
      shape(-24,27,48,32,'#eee3bd',2);line([[-16,36],[10,36]],'#b1bba0',2);line([[-16,44],[2,44]],'#b1bba0',2);line([[5,52],[22,31]],'#bd9560',5);line([[4,53],[7,49]],'#746d54',2);
    }else if(activity==='school_reading'){
      shape(-25,27,50,32,'#d4c59a',2);line([[0,30],[0,56]],'#9f946f',2);for(const y of [36,44,51]){line([[-18,y],[-6,y]],'#f1e2bd',2);line([[6,y],[18,y]],'#f1e2bd',2);}
    }else if(activity==='school_tidy'){
      shape(-20,21,11,25,'#a0b7aa',2);shape(-7,17,11,29,'#c28b76',2);shape(6,24,11,22,'#c6b279',2);shape(-27,39,54,24,'#c7ab7e',3);shape(-10,44,20,7,'#eee0ba',2);line([[-25,40],[25,40]],'#9c8c65',2);
    }
  }
  function outingProps(activity,skin){
    line([[-24,11],[-31,35],[-15,42]],skin.limb,11);line([[24,11],[31,35],[15,42]],skin.limb,11);
    if(activity==='motorbike_tour'){
      line([[-29,34],[-16,39],[16,39],[29,34]],'#647c77',6);line([[-30,33],[-37,21]],'#647c77',3);line([[30,33],[37,21]],'#647c77',3);ellipse(-35,19,7,4,'#a9c1b8');ellipse(35,19,7,4,'#a9c1b8');shape(-14,43,28,17,'#b79462',5);ellipse(0,49,7,4,'#e7d9b3');
    }else if(activity==='domestic_trip'){
      line([[-20,37],[-19,23],[-6,23],[-5,37]],'#8e8566',4);shape(-28,35,34,29,'#b79b71',5);line([[-17,37],[-17,62]],'#d9c49d',3);shape(10,26,22,31,'#d9dfbc',2);line([[14,30],[22,37],[16,44],[27,51]],'#8da799',2);ellipse(24,34,3,3,'#c09574');
    }else if(activity==='golf_round'){
      shape(-24,28,26,40,'#8a9f8e',6);line([[-18,29],[-24,4]],'#a7ae9d',3);line([[-9,29],[-9,2]],'#a7ae9d',3);line([[20,29],[30,85],[39,87]],'#8d927e',4);ellipse(12,91,6,5,'#e9e2c6');line([[-23,45],[-2,45]],'#d7d8b6',3);
    }else if(activity==='circuit_drive'){
      context.strokeStyle='#5f746e';context.lineWidth=6;context.beginPath();context.arc(0,41,24,0,Math.PI*2);context.stroke();line([[-21,34],[0,41],[21,34]],'#5f746e',5);line([[0,42],[0,62]],'#5f746e',5);ellipse(0,41,7,7,'#c9ad75');shape(-10,10,20,8,'#e0c792',2);
    }
  }
  function character(activity, person) {
    if (person.pose === 'crawl') {
      crawlingChild(person);
      return;
    }
    const c = context;
    const resting = activity === 'rest';
    const walk = ['walk', 'run', 'pt', 'garden'].includes(activity);
    const wave = reduced.matches || person.kind !== 'player' ? 0 : Math.sin(elapsed / 470);
    const style = person.appearance,
      skin = style.skin || { face: '#e4ba8e', limb: '#dba77e', neck: '#d8ac7e', blush: '#d89476' };
    c.save();
    c.translate(person.x, person.y + (walk ? wave * 2 : wave * 0.5));
    c.scale(person.scale * (person.facing || 1), person.scale);
    ellipse(0, 104, 40, 6, '#79776126');
    const stride = walk ? wave * 8 : 0,
      trouser = style.outfitPalette === 'indigo' ? '#665d57' : '#5c6b62';
    for (const side of [-1, 1]) {
      const ankle = resting ? side * 28 : side < 0 ? -13 + stride : 19 - stride;
      figurePaint(
        (p) => {
          p.moveTo(side * 2, 48);
          p.lineTo(side * 20, 49);
          if (resting) {
            p.quadraticCurveTo(side * 39, 61, side * 34, 76);
            p.lineTo(ankle + side * 5, 97);
            p.lineTo(ankle - side * 8, 97);
            p.lineTo(side * 20, 75);
            p.quadraticCurveTo(side * 12, 70, side * 2, 61);
          } else {
            p.quadraticCurveTo(side * 21, 70, ankle + side * 7, 96);
            p.lineTo(ankle - side * 7, 96);
            p.quadraticCurveTo(side * 4, 76, side * 2, 62);
          }
        },
        trouser,
        '#45504972',
        1.1
      );
      figureStroke(
        (p) => {
          p.moveTo(side * 12, 63);
          p.quadraticCurveTo(side * (resting ? 26 : 14), 77, ankle, 91);
        },
        '#eee1c421',
        1.3
      );
      figurePaint(
        (p) => {
          p.moveTo(ankle - 7, 95);
          p.quadraticCurveTo(ankle + 1, 92, ankle + 8, 97);
          p.lineTo(ankle + side * 13, 101);
          p.quadraticCurveTo(ankle + side * 12, 107, ankle - 7, 104);
        },
        '#817663',
        '#554c424d',
        0.8
      );
      figureStroke(
        (p) => {
          p.moveTo(ankle - 5, 101);
          p.lineTo(ankle + side * 9, 102);
        },
        '#cfbfa052',
        1.2
      );
    }
    hair(style.hair, style.hairColor, true);
    figurePaint(
      (p) => {
        p.moveTo(-9, -9);
        p.quadraticCurveTo(-23, -7, -28, 5);
        p.lineTo(-26, 26);
        p.quadraticCurveTo(-22, 42, -25, 59);
        p.quadraticCurveTo(-4, 67, 26, 59);
        p.quadraticCurveTo(22, 43, 26, 26);
        p.lineTo(28, 5);
        p.quadraticCurveTo(19, -8, 9, -9);
      },
      style.top,
      '#71564a52',
      1.25
    );
    // A translucent pigment pass and a few seams give cloth depth without noise
    // or randomness that could change an otherwise identical saved portrait.
    c.save();
    c.globalAlpha = 0.1;
    figurePaint(
      (p) => {
        p.moveTo(-18, 4);
        p.quadraticCurveTo(-8, 2, -5, 17);
        p.lineTo(-9, 54);
        p.quadraticCurveTo(-20, 57, -21, 49);
      },
      '#fff0cb',
      null
    );
    c.restore();
    figureStroke(
      (p) => {
        p.moveTo(-22, 55);
        p.quadraticCurveTo(0, 61, 23, 55);
      },
      '#604d3f35',
      1.2
    );
    figureStroke(
      (p) => {
        p.moveTo(16, 34);
        p.quadraticCurveTo(12, 46, 17, 51);
      },
      '#604d3f2b',
      1.1
    );
    if (style.gender === 'woman') {
      figureStroke(
        (p) => {
          p.moveTo(-14, 0);
          p.quadraticCurveTo(-5, 12, 0, 11);
          p.quadraticCurveTo(8, 9, 14, 0);
        },
        style.trim,
        3
      );
      shape(-20, 43, 40, 5, style.trim, 2);
      line(
        [
          [0, 14],
          [0, 40]
        ],
        '#654d3d20',
        1
      );
    } else if (style.gender === 'other') {
      figureStroke(
        (p) => {
          p.moveTo(-14, -1);
          p.quadraticCurveTo(-6, 18, -8, 52);
        },
        style.trim,
        3.5
      );
      shape(10, 19, 9, 13, style.trim, 2);
    } else if (style.gender === 'unspecified') {
      figureStroke(
        (p) => {
          p.moveTo(0, 3);
          p.quadraticCurveTo(-2, 31, 0, 58);
        },
        style.trim,
        2
      );
      for (const y of [19, 31, 43]) ellipse(5, y, 1.6, 1.6, style.trim);
    } else {
      figureStroke(
        (p) => {
          p.moveTo(-13, 0);
          p.quadraticCurveTo(0, 13, 13, 0);
        },
        style.trim,
        2.8
      );
      shape(9, 18, 10, 10, style.trim, 2);
      line(
        [
          [10, 20],
          [17, 20]
        ],
        '#65534430',
        1
      );
    }
    figurePaint(
      (p) => {
        p.moveTo(-7, -17);
        p.lineTo(8, -17);
        p.lineTo(8, -1);
        p.quadraticCurveTo(0, 7, -8, -1);
      },
      skin.neck || skin.limb,
      '#ae7d5a33',
      0.8
    );
    face(style, skin, {
      resting,
      ill: person.ill,
      reading: ['read', 'study', 'research', 'jobstudy', 'child-book', ...Object.keys(parentingAges)].includes(activity)
    });
    hair(style.hair, style.hairColor, false);
    if(parentingAges[activity])parentingProps(activity,skin);
    else if(outingActivities.includes(activity))outingProps(activity,skin);
    else if (['read', 'study', 'research', 'jobstudy', 'child-book'].includes(activity)) { line([[-24, 11], [-30, 40], [-9, 44]], skin.limb, 11); line([[24, 11], [31, 39], [11, 44]], skin.limb, 11); shape(-25, 27, 50, 30, '#f2dfaa', 2); line([[0, 29], [0, 55]], '#b7a06f', 2); }
    else if (activity === 'child-play') { line([[-24,11],[-30,35],[-13,43]],skin.limb,11);line([[24,11],[30,35],[13,43]],skin.limb,11);ellipse(0,40,19,18,'#d3b264');line([[-14,34],[13,45]],'#f1dca3',3); }
    else if (activity === 'child-toddler') { line([[-24,11],[-31,29],[-16,33]],skin.limb,11);line([[24,11],[31,29],[16,33]],skin.limb,11);ellipse(0,37,20,21,'#d6b379');ellipse(-15,19,8,8,'#d6b379');ellipse(15,19,8,8,'#d6b379');ellipse(-6,32,2,2,'#7e694d');ellipse(6,32,2,2,'#7e694d'); }
    else if (activity === 'child-adult' || activity === 'child-leave') { line([[-24,11],[-30,39],[-7,43]],skin.limb,11);line([[24,11],[30,38],[14,42]],skin.limb,11);shape(-10,25,22,33,'#607f78',3);shape(-6,29,14,23,'#dbe3cb',2);if(activity==='child-leave'){shape(-24,-4,48,8,'#596e59',2);shape(7,14,15,10,'#bec8a0',1);line([[-16,17],[-2,17]],'#4d6350',3);} }
    else if (activity === 'photo') { line([[-22, 10], [-32, -8], [-13, -13]], skin.limb, 11); line([[23, 10], [31, -7], [14, -13]], skin.limb, 11); shape(-19, -20, 38, 25, '#536157', 4); ellipse(0, -8, 10, 10, '#273d39'); ellipse(0, -8, 5, 5, '#8fafa3'); }
    else if (activity === 'music') { line([[-23, 12], [-35, 40], [-10, 43]], skin.limb, 11); line([[23, 12], [30, 35], [14, 40]], skin.limb, 11); ellipse(-3, 46, 20, 24, '#d6ac6e', -.3); shape(8, 3, 9, 53, '#9e7d53', 3); ellipse(-1, 41, 7, 7, '#705f40'); }
    else if (activity === 'draw') { line([[-23, 12], [-30, 44]], skin.limb, 11); line([[23, 12], [42, 18], [58, 4 + wave * 3]], skin.limb, 11); line([[57, 5], [67, -16 + wave * 3]], '#6c7455', 3); }
    else if (['pottery','cook','garden'].includes(activity)) { line([[-23,12],[-31,37],[-12,43]],skin.limb,11);line([[23,12],[31,37],[12,43]],skin.limb,11);if(activity==='garden')plant(0,36,.35);else { ellipse(0,43,20,14,activity==='cook'?'#e1c792':'#ad7855');ellipse(0,36,20,5,activity==='cook'?'#82965b':'#cc9f79'); if(activity==='cook')line([[10,34],[23,5+wave*3]],'#84684b',4); } }
    else if (activity === 'care') { line([[-23,12],[-29,38],[-8,45]],skin.limb,11);line([[23,12],[28,35],[8,45]],skin.limb,11);shape(-23,27,46,29,'#d5c49a',3);line([[0,30],[0,53]],'#9f946f',2);line([[-16,36],[-6,36]],'#f1e2bd',3);line([[6,41],[16,41]],'#f1e2bd',3); }
    else if (activity === 'cleaning' || activity === 'chores' && !!state?.household) { line([[-24,11],[-33,42]],skin.limb,11);line([[24,11],[29,32],[36,40]],skin.limb,11);line([[37,17],[37,90]],'#a48c5d',5);shape(22,86,31,12,'#c8d2b3',3); }
    else if (activity === 'culture' || activity === 'cinema') { line([[-24,11],[-29,37],[-9,43]],skin.limb,11);line([[24,11],[30,37],[11,43]],skin.limb,11);shape(-23,28,46,28,'#e9c27e',3);line([[-11,31],[-11,53]],'#b18a56',2);text('★',-3,49,19,'#927550'); }
    else if (activity === 'delivery') { shape(-23,3,46,54,'#b68953',7);line([[-16,11],[16,11]],'#e9dfad',4);line([[-24,11],[-34,36],[-17,44]],skin.limb,11);line([[24,11],[34,36],[17,44]],skin.limb,11);shape(-24,28,48,34,'#d7ad75',3);line([[0,29],[0,59]],'#f0dbb4',5);line([[-19,35],[-9,35]],'#af875c',2); }
    else if (activity === 'parttime') { shape(-19,10,38,51,'#e0d3ae',4);line([[-15,1],[-13,13],[13,13],[15,1]],'#e0d3ae',4);line([[-24,11],[-31,37],[-13,43]],skin.limb,11);line([[24,11],[31,35],[13,40]],skin.limb,11);shape(-22,30,43,29,'#8ca091',3);line([[-16,35],[15,35]],'#dbe2cd',2);shape(6,21,16,18,'#677e72',3); }
    else if (activity === 'sideproject') { line([[-24,11],[-31,38],[-10,44]],skin.limb,11);line([[24,11],[31,38],[10,44]],skin.limb,11);shape(-27,23,54,34,'#708b86',3);shape(-22,27,44,24,'#d9e2cd',2);shape(-30,55,60,5,'#59766e',2);ellipse(0,36,6,6,'#d8b879');line([[-3,43],[3,43]],'#b2965d',2); }
    else {
      for(const side of [-1,1]){
        figureStroke(p=>{p.moveTo(side*24,11);p.quadraticCurveTo(side*(32+wave),29,side*(resting?22:32)+wave,43);},skin.limb,9.5);
        ellipse(side*(resting?22:32)+wave,44,5,6,skin.face,side*.15);
        figureStroke(p=>{p.moveTo(side*(resting?21:31)+wave,44);p.lineTo(side*(resting?23:33)+wave,47);},'#b181624d',.8);
      }
    }
    for(const side of [-1,1])figurePaint(p=>{p.moveTo(side*18,-3);p.quadraticCurveTo(side*29,-1,side*30,12);p.lineTo(side*28,20);p.lineTo(side*19,18);p.quadraticCurveTo(side*21,7,side*18,-3);},style.top,'#6e534344',.9);
    if(person.ill){shape(-22,-51,44,10,'#d1ded6',3);line([[-16,-47],[15,-47]],'#edf1e5',2);ellipse(-17,-24,5,3,'#c3826e');ellipse(17,-24,5,3,'#c3826e');}
    if(person.recovering==='traffic_minor'){shape(-36,28,17,12,'#eeead7',3);line([[-32,32],[-23,32]],'#c7c6ae',2);}
    else if(person.recovering){line([[-18,-2],[0,9],[19,-2]],'#d2bc91',8);line([[12,5],[17,29]],'#d2bc91',7);}
    c.restore();
  }
  function swatch(points, color) {
    context.beginPath();
    context.moveTo(...points[0]);
    for (const point of points.slice(1)) context.lineTo(...point);
    context.closePath();
    context.fillStyle = color;
    context.fill();
  }

  function paintedRoom(room, housing, month) {
    const palette = room.colors;
    const wall = room.legacy && housing === 'shared' ? '#e5e7d7' : palette.wall;
    shape(0, 0, 760, 351, wall);
    if (canvas.ownerDocument) {
      const wash = context.createRadialGradient(175, 180, 45, 180, 180, 620);
      wash.addColorStop(0, '#fff5cf53');
      wash.addColorStop(.56, '#ffe7c21b');
      wash.addColorStop(1, '#77687825');
      context.fillStyle = wash;
      context.fillRect(0, 0, 760, 340);
    }
    shape(0, 348, 760, 202, palette.floor);
    shape(0, 338, 760, 10, palette.trim);
    shape(0, 338, 760, 2, '#fff9de99');
    shape(0, 348, 760, 3, '#74573b24');

    // Short end joints drift farther apart towards the front of the room.
    const boardRows = [350, 369, 394, 425, 464, 511, 555];
    boardRows.slice(1).forEach((bottom, row) => {
      const top = boardRows[row], seam = 46 + (143 * row) % 270;
      if (row % 2 === 0) shape(0, top, 760, bottom - top, '#fff2cf1c');
      line([[0, bottom], [760, bottom]], palette.floorLine, 1.6);
      for (let x = seam; x < 760; x += 259 + row * 12) {
        line([[x, top], [x + (x - 380) * .035, bottom]], palette.floorLine, 1.4);
        line([[x + 15, bottom - 6], [x + 40, bottom - 7], [x + 71, bottom - 6]], '#96775225', 1.4);
      }
    });
    const springSummer = month >= 3 && month <= 8;
    const sunlight = springSummer ? '#fff6d34d' : '#fff1ce70';
    const reach = springSummer ? 70 : 135;
    const width = room.layout === 'wide-window' ? 320 : 198;
    for (const offset of [0, width / 2]) {
      const left = 101 + offset, right = left + width / 2 - 6;
      swatch([[left, 351], [right, 351], [right + reach, 447], [left + reach, 447]], sunlight);
      swatch([[left + reach + 8, 453], [right + reach + 8, 453],
        [right + reach * 1.5, 498], [left + reach * 1.5, 498]], sunlight);
    }
    windowView(month, room);
  }

  function wovenRug(palette) {
    const x = 380, y = 463;
    ellipse(x + 4, y + 4, 231, 58, '#866e4b39');
    ellipse(x, y, 232, 60, palette.rug);
    ellipse(x, y, 225, 56, palette.rugInner);
    ellipse(x, y, 214, 51, palette.rug);
    ellipse(x, y, 210, 49, palette.rugInner);
    // The broad band and little slanted stitches read as braided wool at phone size.
    for (let stitch = 0; stitch < 78; stitch++) {
      const a = stitch * 2 * Math.PI / 78;
      line([[x + 219 * Math.cos(a), y + 53 * Math.sin(a)],
        [x + 222 * Math.cos(a + .016), y + 55 * Math.sin(a + .016)]], '#fff5d7a6', 1.8);
    }
  }

  function upholsteredSofa(palette) {
    const wood = '#866b50';
    ellipse(173, 430, 101, 11, '#78664833');
    swatch([[82, 410], [93, 410], [86, 438], [80, 439]], wood);
    swatch([[238, 411], [246, 411], [251, 436], [245, 437]], wood);
    shape(69, 330, 193, 80, palette.sofaDark, 23);
    shape(73, 328, 185, 63, palette.sofa, 21);
    line([[91, 337], [114, 333], [226, 333], [245, 339]], '#fff6db58', 2.4);
    shape(83, 373, 166, 42, palette.sofaDark, 11);
    shape(85, 369, 77, 26, palette.cushion, 10);
    shape(163, 369, 82, 26, palette.cushion, 10);
    line([[91, 393], [156, 394]], '#fff4d860', 2);
    line([[170, 394], [236, 393]], '#fff4d860', 2);
    for (const x of [65, 240]) {
      shape(x, 353, 26, 59, palette.sofaDark, 12);
      shape(x + 1, 351, 24, 24, palette.sofa, 10);
      line([[x + 6, 356], [x + 13, 354], [x + 18, 355]], '#fff8e37a', 2);
    }
    context.save();
    context.translate(111, 362);
    context.rotate(-.17);
    shape(-19, -16, 39, 34, '#6d573733', 7);
    shape(-20, -19, 38, 34, palette.accent, 7);
    for (const x of [-11, 0, 11]) {
      line([[x - 3, -7], [x, -11], [x + 3, -7], [x, -3], [x - 3, -7]], '#fff0c6b0', 1.6);
    }
    context.restore();
    // Folded throw over the opposite arm.
    swatch([[214, 340], [232, 341], [238, 371], [240, 386], [220, 384]], '#eee3ca');
    for (const y of [373, 377]) line([[219, y], [238, y + 2]], palette.sofaDark, 2);
    for (let x = 221; x < 240; x += 4) line([[x, 384], [x + 1, 389]], '#dfd0ac', 2);
  }

  function readingTable() {
    ellipse(584, 439, 78, 8, '#79634229');
    for (const [x, foot] of [[517, 510], [638, 646]]) {
      swatch([[x - 4, 381], [x + 5, 381], [foot + 3, 439], [foot - 2, 439]], '#956e51');
    }
    shape(514, 380, 129, 9, '#987458', 2);
    shape(502, 372, 153, 12, '#ad805d', 6);
    shape(502, 370, 153, 8, '#d1a57b', 5);
    // A cloth-bound journal with a bookmark and a glazed cup.
    shape(542, 359, 49, 10, '#68877e', 2);
    shape(544, 361, 45, 5, '#ece1c6', 1);
    swatch([[577, 364], [582, 364], [582, 373], [579, 370], [577, 373]], '#bd745e');
    ellipse(614, 369, 16, 3, '#b89e80');
    ellipse(624, 357, 7, 7, '#a38363');
    ellipse(625, 357, 4, 4, '#e9dbbe');
    shape(602, 349, 20, 20, '#ecdfc3', 7);
    ellipse(612, 350, 10, 3.2, '#ffedd5');
    ellipse(612, 350, 7.4, 1.7, '#795542');
    line([[606, 354], [607, 361]], '#fff4d8', 2);
  }

  // A repeatable fine paper tooth ties the washes, figures and ink together.
  // Build it once, independently of the simulation's random number streams.
  let paperTile;
  const paperPatterns = new WeakMap();
  function paperFinish() {
    if (!canvas.ownerDocument) return;
    if (!paperTile) {
      paperTile = canvas.ownerDocument.createElement('canvas');
      paperTile.width = paperTile.height = 128;
      const tile = paperTile.getContext('2d');
      const grain = tile.createImageData(128, 128);
      let bits = 13781;
      for (let i = 0; i < grain.data.length; i += 4) {
        bits = (Math.imul(bits, 1664525) + 1013904223) >>> 0;
        const ink = bits & 0x80000000 ? 55 : 255;
        grain.data.set([ink, ink, ink, (bits >>> 24) % 13], i);
      }
      tile.putImageData(grain, 0, 0);
    }
    if (!paperPatterns.has(context)) paperPatterns.set(context, context.createPattern(paperTile, 'repeat'));
    context.fillStyle = paperPatterns.get(context);
    context.fillRect(0, 0, 760, 550);
  }

  function draw() { if (!canvas || !context) return; const c = context, dpr = Math.min(root.devicePixelRatio || 1, 2), width = canvas.clientWidth || 760, height = canvas.clientHeight || 550;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
    c.save();
    c.setTransform(dpr * width / 760, 0, 0, dpr * height / 550, 0, 0); c.clearRect(0, 0, 760, 550);
    const month=Number((state?.date||'2026-01-01').slice(5,7)),housing=state?.config?.housing||'studio',room=homeStyle(state?.config),theme=room.colors;
    c.save();if(room.mirrored){c.translate(760,0);c.scale(-1,1);}
    paintedRoom(room, housing, month);
    wovenRug(theme);
    upholsteredSofa(theme);
    if (room.decor !== 'books') {
      for (const y of [109, 201, 294]) shape(536, y, 148, 7, '#b69970', 2);
      line([[548, 118], [548, 130]], '#9d8c64', 3);
      line([[671, 118], [671, 130]], '#9d8c64', 3);
      books(548, 109, 5);
      pottery(651, 98, 1.1);
      if (room.decor !== 'music') picture(550, 148, 40, 52);
      plant(654, 185, .45);
      books(552, 294, 3);
      pottery(622, 282, 1.2);
    }
    if (room.decor !== 'music') decor(room);
    const artifacts = state?.artifacts || []; artifacts.slice(-7).forEach((a, i) => { const kind = a.activityId || a.activity || a.type || ''; if (kind === 'pottery') pottery(595 + i % 3 * 29, 281 - Math.floor(i / 3) * 92, .85); else if (kind === 'photo' || kind === 'draw') picture(room.layout==='wide-window'?547+i%3*47:328+i%3*48,room.layout==='wide-window'?148+Math.floor(i/3)*48:127+Math.floor(i/3)*56,37,45,i); else books(603 + i % 3 * 18, 201, 1); });
    if (housing === 'apartment') { shape(680, 331, 73, 67, '#c4cbb4', 7); shape(681, 331, 72, 8, '#a9b99e', 2); line([[700, 345], [700, 385]], '#b0bba0', 1); }
    if(housing==='shared'&&room.legacy){picture(339,93,43,51,1);text('HOME',341,164,11,'#a79371','Georgia');}
    if (Number(state?.config?.children) > 0 && (!Array.isArray(state.config.childProfiles)||state.config.childProfiles.some(p=>p.age<13))) { shape(99, 454, 21, 21, '#b57b5b', 2); shape(120, 458, 17, 17, '#7e9980', 2); shape(112, 437, 17, 17, '#d5b678', 2); }
    if(state?.household?.cleanliness<45){shape(23,478,46,12,'#b6a184',5);shape(35,470,34,12,'#a8b4a0',5);shape(76,491,31,11,'#d5b68b',2);line([[82,494],[99,494]],'#b1946d',2);ellipse(56,513,13,4,'#b39d7c');}
    else if(state?.household?.cleanliness>=80){line([[34,447],[34,463]],'#f4efd5',2);line([[27,455],[41,455]],'#f4efd5',2);line([[691,489],[691,501]],'#f4efd5',2);line([[685,495],[697,495]],'#f4efd5',2);}
    if (state?.config?.transport === 'walk') { shape(674, 459, 28, 12, '#af805d', 5); shape(704, 459, 28, 12, '#af805d', 5); line([[680,461],[689,461]],'#e9d7b4',2); line([[710,461],[719,461]],'#e9d7b4',2); }
    if(room.legacy||room.decor!=='music')plant(705,382,1.08);
    readingTable();
    if (state?.config?.transport === 'car') {
      line([[519, 372], [532, 369], [533, 372]], '#897b63', 2.5);
      ellipse(518, 372, 4.5, 2.2, '#776d5b');
      ellipse(518, 372, 2.6, 1, '#d5ae83');
    } else if (state?.config?.transport !== 'walk') {
      swatch([[517, 368], [534, 368], [531, 373], [513, 373]], '#69877b');
      line([[518, 371], [525, 371]], '#e0dec0', 1);
    }
    if (active === 'draw') { line([[454, 350], [477, 282], [501, 351]], '#a78959', 4); picture(453, 275, 48, 57, 1); }
    if (['study', 'overtime', 'research', 'jobstudy'].includes(active)) { shape(553, 327, 43, 32, '#708575', 3); shape(557, 331, 35, 24, '#c7d4bc', 2); shape(549, 359, 52, 4, '#657c6f', 2); }
    if(!room.legacy&&room.decor==='music')decor(room);
    c.restore();
    const family = familyLayout(state?.config, active, state);
    if (family.spouse) character(family.spouse.activity, family.spouse);
    character(active, family.player);
    family.children.forEach(child => character(child.activity, child));
    // Hang the small date page clear of the wide window and its hanging planter.
    const calendarX = room.mirrored ? 397 : room.layout === 'wide-window' ? 706 : 333;
    const calendarY = room.layout === 'wide-window' && room.decor === 'plants' ? 158 : 66;
    line([[calendarX + 3, calendarY], [calendarX + 17, calendarY - 10], [calendarX + 31, calendarY]], '#ae987d', 1.5);
    ellipse(calendarX + 17, calendarY - 10, 2, 2, '#887458');
    shape(calendarX + 2, calendarY + 3, 34, 37, '#7b684523', 2);
    shape(calendarX, calendarY, 34, 37, '#fff5de', 2);
    shape(calendarX, calendarY, 34, 5, '#ad765d', 2);
    text(String(month).padStart(2, '0'), calendarX + 7, calendarY + 27, 19, '#775f4b', 'Georgia');
    paperFinish();
    c.restore();
  }
  function loop(timestamp) {
    if (!canvas?.isConnected) return;
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    const resized = canvas.width !== Math.round(canvas.clientWidth * dpr) ||
      canvas.height !== Math.round(canvas.clientHeight * dpr);
    const sincePaint = timestamp - lastFrame;
    if (resized || (!reduced.matches && sincePaint >= 32)) {
      if (!reduced.matches && lastFrame) elapsed += Math.min(80, sincePaint);
      lastFrame = timestamp;
      draw();
    }
    frame = requestAnimationFrame(loop);
  }
  reduced.addEventListener?.('change', draw);
  const api = { attach(element, nextState, activity) { if (frame) cancelAnimationFrame(frame); canvas = element; if (!canvas) return; context = canvas.getContext('2d'); state = nextState; active = activity || 'rest'; lastFrame = 0; draw(); frame = requestAnimationFrame(loop); }, update(nextState, activity) { state = nextState; active = activity || active; draw(); }, advance(ms) { elapsed += Number(ms) || 0; draw(); }, describe() { const family = familyLayout(state?.config, active, state); return { date:state?.date||null, coordinateSystem: 'room canvas, origin top-left, x right, y down; logical 760 × 550', character: { ...family.player, gender: family.player.appearance.gender }, home:homeStyle(state?.config), family: { maritalStatus: family.maritalStatus, spouse: family.spouse, children: family.children, childCount: family.childCount, childAge: family.childAge, visibleChildCount:family.visibleChildCount, awayChildren:family.awayChildren, personCount: family.personCount }, household:state?.household?{cleanliness:state.household.cleanliness,appearance:state.household.cleanliness<45?'cluttered':state.household.cleanliness>=80?'tidy':'lived-in'}:null, healthEpisode:state?.healthEpisode?{...state.healthEpisode}:null, recovery:state?.flags?.recoveryUntil?{cause:state.flags.recoveryCause,until:state.flags.recoveryUntil,active:state.flags.recoveryUntil>=state.date}:null,overloadSaturday:state?.flags?.overloadSaturday||null,vaccineDate:state?.flags?.vaccineDate||null, seasonMonth: Number((state?.date || '2026-01-01').slice(5, 7)), artifacts: state?.artifacts?.length || 0, reducedMotion: reduced.matches }; }, familyLayout, appearance, homeStyle, OPTIONS };
  root.S2Scene = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
