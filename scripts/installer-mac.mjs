// Installerer dist/mac-arm64/Liturgi.app i /Applications.
//
// Hvorfor ikke bare `cp -R`?
//  1. `cp -R kilde /Applications/` NESTER appen (Liturgi.app/Liturgi.app) når
//     målet finnes fra før — gammel app blir stående.
//  2. electron-builder uten signaturidentitet endrer Info.plist etter
//     Electron sin linker-signatur (ad-hoc) — forseglingen stemmer da ikke,
//     og macOS dreper appen ved oppstart: SIGKILL «Taskgated Invalid
//     Signature» (crash-rapport 12.2026). Scriptet verifiserer signaturen og
//     re-signerer ad-hoc der det trengs.
//
// Regler: aldri rm — gammel app flyttes til ~/.Trash. Appen avslutter først
// hvis den kjører.
import { execSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, renameSync } from 'fs';
import { homedir } from 'os';
import { basename, dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const kilde = join(root, 'dist', 'mac-arm64', 'Liturgi.app');
const mal = '/Applications/Liturgi.app';

const kjor = (cmd, taastille = false) => {
	const r = spawnSync('/bin/zsh', ['-c', cmd], { stdio: taastille ? 'inherit' : 'pipe', encoding: 'utf8' });
	return { ok: r.status === 0, ut: (r.stdout ?? '') + (r.stderr ?? ''), status: r.status };
};

if (!existsSync(kilde)) {
	console.error('Fant ikke ' + kilde + ' — kjør electron-builder --mac først.');
	process.exit(1);
}

// 1) avslutt appen hvis den kjører (ignorer feil — den kjører kanskje ikke)
kjor(`osascript -e 'tell application "Liturgi" to quit' 2>/dev/null || true`);
execSync('sleep 1');

// 2) flytt gammel app til papirkurven (aldri rm)
if (existsSync(mal)) {
	const trash = join(homedir(), '.Trash');
	mkdirSync(trash, { recursive: true });
	let papir = join(trash, 'Liturgi.app');
	let n = 2;
	while (existsSync(papir)) papir = join(trash, `Liturgi (${n++}).app`);
	renameSync(mal, papir);
	console.log('Gammel app flyttet til ' + papir);
}

// 3) ditto bevarer metadata og signatur, og KAN ikke nestes slik cp -R kan
execSync(`ditto "${kilde}" "${mal}"`, { stdio: 'inherit' });

// 4) xattr er faretruende for signaturvalidering i noen macOS-varianter — rydd
kjor(`xattr -dr com.apple.quarantine "${mal}" 2>/dev/null || true`);

// 5) verifiser signaturen; re-signer ad-hoc hvis forseglingen er brutt
let v = kjor(`codesign --verify --deep --strict "${mal}" 2>&1`);
if (!v.ok) {
	console.log('Signaturen er ugyldig (' + v.ut.trim().split('\n')[0] + ') — re-signerer ad-hoc …');
	const rs = kjor(`codesign --force --deep --sign - "${mal}" 2>&1`);
	if (!rs.ok) {
		console.error('Re-signering feila:\n' + rs.ut);
		process.exit(1);
	}
	v = kjor(`codesign --verify --deep --strict "${mal}" 2>&1`);
	console.log(v.ok ? 'Signaturen er nå gyldig (ad-hoc).' : 'Fortsatt ugyldig etter re-signering:\n' + v.ut);
	if (!v.ok) process.exit(1);
} else {
	console.log('Signaturen er gyldig.');
}

// 6) rydd opp i cp -R-nestet fra tidligere forsøk (Liturgi.app inne i appen)
const nestet = join(mal, 'Liturgi.app');
if (existsSync(nestet)) {
	const trash = join(homedir(), '.Trash');
	let mal2 = join(trash, 'Liturgi-nestet.app');
	let n = 2;
	while (existsSync(mal2)) mal2 = join(trash, `Liturgi-nestet (${n++}).app`);
	renameSync(nestet, mal2);
	console.log('Nestet app fra tidligere cp -R flyttet til ' + mal2);
}

console.log('Installert: ' + mal);
