import { generateKeyPairSync } from 'node:crypto';
const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
const {x,y}=publicKey.export({format:'jwk'});
console.log('PUSH_PUBLIC='+Buffer.concat([Buffer.from([4]),Buffer.from(x,'base64url'),Buffer.from(y,'base64url')]).toString('base64url'));
console.log('PUSH_PRIVATE='+JSON.stringify(privateKey.export({format:'jwk'})));
