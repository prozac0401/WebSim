/* Assemble the reviewable, source-linked feature collections for offline use. */
const fs = require('node:fs');
const path = require('node:path');
const data = {};
for (const region of ['korea', 'overseas']) {
  const dir = path.join(__dirname, region);
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('-features.json')).sort()) {
    const collection = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    const id = collection.circuitId || file.replace('-features.json', '');
    if (data[id]) throw Error(`Duplicate environment: ${id}`);
    const reliefPath = path.join(dir, id + '-relief.json');
    if (fs.existsSync(reliefPath)) {
      const relief = JSON.parse(fs.readFileSync(reliefPath, 'utf8'));
      if (relief.circuitId !== id || collection.sources.some(source => source.id === relief.source.id)) {
        throw Error(`Invalid relief source for ${id}`);
      }
      collection.sources.push(relief.source);
      Object.assign(collection.metadata, { terrainReliefGrid: relief.terrainReliefGrid, terrainCrossSections: relief.terrainCrossSections });
    }
    const forestPath = path.join(dir, id + '-forest.json');
    if (fs.existsSync(forestPath)) {
      const forest = JSON.parse(fs.readFileSync(forestPath, 'utf8'));
      if (forest.circuitId !== id || forest.schema !== 1) throw Error('Invalid forest mesh for ' + id);
      collection.forestMesh = forest.forestMesh;
      collection.sources.push(forest.source);
    }
    const railsPath = path.join(dir, id + '-guardrails.json');
    if (fs.existsSync(railsPath)) {
      const rails = JSON.parse(fs.readFileSync(railsPath, 'utf8'));
      if (rails.circuitId !== id || !rails.guardrails?.length) throw Error('Invalid guardrails for ' + id);
      collection.guardrails = rails.guardrails;
      collection.railGrades = rails.railGrades;
      collection.sources.push(rails.source);
    }
    const fencesPath = path.join(dir, id + '-fences.json');
    if (fs.existsSync(fencesPath)) {
      const fences = JSON.parse(fs.readFileSync(fencesPath, 'utf8'));
      if (fences.circuitId !== id || !fences.fences.length) throw Error('Invalid fence source for ' + id);
      collection.tracksideFences = fences.fences;
      collection.sources.push(fences.source);
    }
    data[id] = collection;
  }
}
fs.writeFileSync(path.join(__dirname, '../../track-environment-data.js'),
  '/* Photo-interpreted circuit surroundings. Boundaries and object heights are approximate; see data/environment/README.md. */\n' +
  '(function(root){const data=' + JSON.stringify(data) + ';if(typeof module!=="undefined"&&module.exports)module.exports=data;root.TrackEnvironmentData=data;})(typeof window!=="undefined"?window:globalThis);\n');
console.log('Environment collections:', Object.keys(data).join(', ') || '(none yet)');
