const fs = require('fs');
const vm = require('vm');
const ts = require(process.cwd() + '/node_modules/typescript');
const assert = require('assert/strict');
function load(file, modules) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText;
  const exports = {};
  vm.runInThisContext('(function(require,exports){' + code + '\n})', {filename:file})((name) => {
    if (name in modules) return modules[name];
    return require(name);
  }, exports);
  return exports;
}
const dispatch = load('lib/dispatch.ts', {'./delivery': {distanceKm: () => 1}});
const pushes = [];
const server = load('lib/dispatchServer.ts', {
  'server-only': {},
  'firebase-admin/firestore': {FieldValue: {arrayUnion: (...v) => v, serverTimestamp: () => 0}},
  './dispatch': dispatch,
  './delivery': {distanceKm: () => 1},
  './regions': {regionAt: () => 'RIBERALTA'},
  './push': {driverUids: async () => [], sendPush: async (uids, payload) => {pushes.push({uids, payload}); return uids.length;}},
});
const now = Date.now();
const drivers = {
 dual: {vehicleType:'MOTOTAXI', multiVehicleRequests:true},
 moto: {vehicleType:'MOTOTAXI', multiVehicleRequests:true},
 pending: {vehicleType:'MOTOTAXI', multiVehicleRequests:true},
 old: {vehicleType:'MOTOTAXI'},
 auto: {vehicleType:'TAXI_AUTO', multiVehicleRequests:true},
};
const vehicles = {
 dual: [{type:'MOTOTAXI',status:'APPROVED'},{type:'TAXI_AUTO',status:'APPROVED'}],
 moto: [{type:'MOTOTAXI',status:'APPROVED'}],
 pending: [{type:'MOTOTAXI',status:'APPROVED'},{type:'TAXI_AUTO',status:'PENDING'}],
 auto: [{type:'TAXI_AUTO',status:'APPROVED'}],
};
const docs = entries => entries.map(([id, data]) => ({id, data:()=>data}));
const db = {collection(name) {
 if(name === 'online_drivers') return {get:async()=>({docs:docs(Object.entries(drivers).map(([id,d])=>[id,{...d,connectedAtMs:now,currentLocation:{lat:-11,lng:-66}}]))})};
 if(name === 'driver_verifications') return {doc:()=>({get:async()=>({data:()=>({status:'APPROVED'})})})};
 if(name === 'driver_vehicles') return {where:(_field,_op,id)=>({get:async()=>({docs:docs((vehicles[id]||[]).map((v,i)=>[String(i),v]))})})};
 if(name === 'rides') return {doc:()=>({update:async()=>{}})};
 throw Error(name);
}};
(async()=>{
 const ride = {status:'SEARCHING_DRIVER',passengerId:'passenger',serviceType:'TAXI_AUTO',pickup:{lat:-11,lng:-66},createdAtMs:now,price:12,boostStartPrice:11};
 await server.pushRideWave(db,'test',ride);
 assert.deepEqual(pushes.map(p=>p.uids[0]).sort(),['auto','dual']);
 assert(pushes.every(p=>p.payload.title.includes('Taxi Auto')));
 pushes.length=0;
 await server.pushRideBoost(db,'test',ride);
 assert.deepEqual(pushes.map(p=>p.uids[0]).sort(),['auto','dual']);
 assert(pushes.every(p=>p.payload.body.includes('+1 Bs')));
 pushes.length=0;
 await server.pushRideWave(db,'test',{...ride,serviceType:'MOTOTAXI'});
 assert.deepEqual(pushes.map(p=>p.uids[0]).sort(),['dual','moto','old','pending']);
 console.log('OK: solicitudes y aumento simulados, auto/moto/aprobación/versiones antiguas');
})().catch(e=>{console.error(e);process.exitCode=1});
