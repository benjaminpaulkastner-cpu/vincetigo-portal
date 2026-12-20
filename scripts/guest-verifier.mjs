import { randomBytes, pbkdf2Sync } from 'node:crypto';
import { readFileSync } from 'node:fs';

if (process.stdin.isTTY) throw Error('Pipe the private password via standard input.');
const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
if (password.length < 14 || password.length > 256) throw Error('Use 14–256 characters for the new test password.');
const salt = randomBytes(16);
const digest = pbkdf2Sync(password, salt, 100000, 32, 'sha256');
process.stdout.write(['pbkdf2-sha256', 100000, salt.toString('base64url'), digest.toString('base64url')].join('$'));
