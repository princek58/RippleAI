export type Lang = 'en' | 'hi';

export interface HowToFixGuidance {
  whatItMeans: string;
  steps: string[];
  verify: string;
  caution?: string;
}

export const HOW_TO_FIX_DATA: Record<string, Record<Lang, HowToFixGuidance>> = {
  circular_dependency: {
    en: {
      whatItMeans:
        'Two or more files import each other, so they form a loop. This can cause values to be undefined at start-up or make the load order confusing. Ripple AI has not confirmed that it breaks anything.',
      steps: [
        'Open the files named in the evidence.',
        'Find what they share, for example a helper, a constant or a type.',
        'Move the shared part into a third file.',
        'Make both files import from the third file instead of from each other.',
        'Run your own tests, then upload and scan the project again.',
      ],
      verify: 'After a new scan, this circular dependency finding should be gone.',
    },
    hi: {
      whatItMeans:
        'Do ya zyada files ek doosre ko import karti hain, isse ek gol chakkar (loop) ban jata hai. Isse start-up par value undefined ho sakti hai ya loading ka order uljha sakta hai. Ripple AI ne ye confirm nahi kiya hai ki isse kuch toot raha hai.',
      steps: [
        'Evidence mein jo files likhi hain unhe kholo.',
        'Dekho ki dono mein kya common hai, jaise helper, constant ya type.',
        'Us common hisse ko ek teesri file mein le jao.',
        'Dono files ko ek doosre ki jagah us teesri file se import karao.',
        'Apne tests chalao, phir project dobara upload karke scan karo.',
      ],
      verify: 'Naye scan ke baad ye circular dependency wali finding nahi dikhni chahiye.',
    },
  },
  api_response_shape: {
    en: {
      whatItMeans:
        'The frontend code reads or destructures a property from an API response that the backend route handler does not explicitly return in its literal response object.',
      steps: [
        'Check the frontend file and line where the property is accessed.',
        'Check the backend route handler file and line to inspect the returned object keys.',
        'Update either the backend route to return the expected property, or adjust the frontend access.',
        'Run automated tests and rescan the project.',
      ],
      verify: 'After rescanning, the response shape mismatch finding should be resolved.',
    },
    hi: {
      whatItMeans:
        'Frontend code API response se aisi property access kar raha hai jo backend route handler apne response object mein nahi bhejta.',
      steps: [
        'Frontend file aur line check karein jahan property padhi ja rahi hai.',
        'Backend route handler file check karein jahan response object banaya gaya hai.',
        'Ya to backend mein required property add karein, ya frontend code adjust karein.',
        'Tests chalayein aur project ko dubara scan karein.',
      ],
      verify: 'Dubara scan karne par ye mismatch finding hat jaani chahiye.',
    },
  },
  broken_import: {
    en: {
      whatItMeans:
        'A file imports a path that does not exist in the uploaded project, so that import cannot be resolved.',
      steps: [
        'Open the file and line shown in the evidence.',
        'Check the spelling of the path and the folder names.',
        'Check capital and small letters. Some systems treat Fee.js and fee.js as different files.',
        'Find out whether the target file was renamed, moved or deleted.',
        'Fix the path, or restore the missing file, then scan again.',
      ],
      verify: 'After a new scan, the broken import finding for this line should be gone.',
      caution: 'Ripple AI does not know whether this code path runs in production.',
    },
    hi: {
      whatItMeans:
        'Ek file aisa path import kar rahi hai jo upload kiye gaye project mein hai hi nahi, isliye wo import resolve nahi ho pa raha.',
      steps: [
        'Evidence mein dikhayi gayi file aur line kholo.',
        'Path aur folder ke naam ki spelling check karo.',
        'Bade aur chhote akshar check karo. Kuch systems Fee.js aur fee.js ko alag file maante hain.',
        'Pata karo ki wo file rename, move ya delete to nahi hui.',
        'Path theek karo ya missing file wapas lao, phir dobara scan karo.',
      ],
      verify: 'Naye scan ke baad is line ki broken import wali finding nahi dikhni chahiye.',
      caution: 'Ripple AI ko nahi pata ki ye code production mein chalta hai ya nahi.',
    },
  },
  isolated_file: {
    en: {
      whatItMeans:
        'No other file in the project imports or calls this file. Ripple AI cannot see use by a framework, a build tool or dynamic loading, so this is only a hypothesis.',
      steps: [
        'Search the project for the file name to see whether anything refers to it.',
        'Check package.json scripts, build and routing configuration, and framework conventions.',
        'If it is really unused, ask your team before deleting it.',
        'Commit or back up your project first, then delete or move the file.',
        'Scan again to confirm nothing else broke.',
      ],
      verify:
        'After a new scan, the file should no longer be listed, and no new broken import should appear.',
    },
    hi: {
      whatItMeans:
        'Project ki koi aur file is file ko import ya call nahi karti. Framework, build tool ya dynamic loading se hone wala use Ripple AI dekh nahi sakta, isliye ye sirf ek hypothesis hai.',
      steps: [
        'Project mein file ka naam search karo aur dekho ki koi use karta hai ya nahi.',
        'package.json ke scripts, build aur routing ki configuration, aur framework ke niyam check karo.',
        'Agar sach mein use nahi ho rahi, to delete karne se pehle apni team se poochho.',
        'Pehle project commit ya backup karo, phir file delete ya move karo.',
        'Dobara scan karo aur dekho ki kuch aur to nahi toota.',
      ],
      verify:
        'Naye scan ke baad ye file list mein nahi honi chahiye, aur koi naya broken import nahi aana chahiye.',
    },
  },
  env_undeclared: {
    en: {
      whatItMeans:
        'The code reads an environment variable that is not listed in .env.example. Other developers or the hosting platform may not know it must be set.',
      steps: [
        'Check that the variable name is spelled correctly in the code.',
        'Add the name to .env.example as NAME= with no value.',
        'Put the real value only in your own .env file or in your hosting dashboard.',
        'Never commit real values to the repository.',
        'Restart or redeploy, then scan again.',
      ],
      verify: 'After a new scan, this variable should no longer be reported as undeclared.',
      caution:
        'It may already be set in your deployment environment, which Ripple AI cannot see.',
    },
    hi: {
      whatItMeans:
        'Code ek environment variable padh raha hai jo .env.example mein likha nahi hai. Doosre developers ya hosting platform ko pata nahi hoga ki use set karna zaroori hai.',
      steps: [
        'Code mein variable ke naam ki spelling theek hai ya nahi, check karo.',
        'Naam ko .env.example mein NAAM= ki tarah jodo, bina value ke.',
        'Asli value sirf apni .env file ya hosting dashboard mein rakho.',
        'Asli values ko kabhi repository mein commit mat karo.',
        'Restart ya redeploy karo, phir dobara scan karo.',
      ],
      verify: 'Naye scan ke baad ye variable undeclared nahi dikhna chahiye.',
      caution:
        'Ho sakta hai wo tumhare deployment environment mein pehle se set ho, jo Ripple AI dekh nahi sakta.',
    },
  },
  api_unmatched_call: {
    en: {
      whatItMeans:
        'The frontend calls a URL that no backend route matches. The request may fail with 404 unless a proxy or rewrite handles it.',
      steps: [
        'Compare the URL in the evidence with your backend routes. The closest known route is shown in the likely cause.',
        'Check the HTTP method (GET, POST and so on).',
        'Check route prefixes such as app.use mounts, and any proxy or rewrite settings.',
        'Fix the URL in the frontend, or add the missing route in the backend.',
        'Test in the browser developer tools (Network tab), then scan again.',
      ],
      verify:
        'After a new scan, this unmatched call should be gone, and the request should succeed in the Network tab.',
      caution:
        'A proxy, rewrite rule or dynamic mount may already handle this URL; Ripple AI cannot see those.',
    },
    hi: {
      whatItMeans:
        'Frontend ek aisa URL call kar raha hai jis se koi backend route match nahi karta. Jab tak proxy ya rewrite use sambhal na le, request 404 de sakti hai.',
      steps: [
        'Evidence ke URL ko apne backend routes se milao. Sabse kareeb ka route likely cause mein dikhaya gaya hai.',
        'HTTP method (GET, POST aadi) check karo.',
        'Route ke prefix check karo, jaise app.use mount, aur proxy ya rewrite ki settings.',
        'Frontend mein URL theek karo, ya backend mein missing route jodo.',
        'Browser ke developer tools (Network tab) mein test karo, phir dobara scan karo.',
      ],
      verify:
        'Naye scan ke baad ye unmatched call nahi dikhni chahiye, aur Network tab mein request safal honi chahiye.',
      caution:
        'Proxy, rewrite rule ya dynamic mount pehle se ise sambhal raha ho sakta hai; Ripple AI wo dekh nahi sakta.',
    },
  },
  secret_pattern: {
    en: {
      whatItMeans:
        'Some text in the code looks like a password, key or token. Ripple AI never shows the value. If it is only a placeholder you can ignore it.',
      steps: [
        'If the value is real, treat it as exposed. Revoke or rotate it at the provider first.',
        'Remove it from the code and read it from an environment variable instead.',
        'If it was committed to git, ask a teammate how to remove it from the history, because deleting the line is not enough.',
        'Never paste the secret into this tool, a chat or a ticket.',
        'Scan again.',
      ],
      verify:
        'After a new scan, this finding should be gone, and the old key should no longer work.',
      caution: 'Ripple AI never creates an automatic fix for secrets, on purpose.',
    },
    hi: {
      whatItMeans:
        'Code mein kuch text password, key ya token jaisa dikh raha hai. Ripple AI value kabhi nahi dikhata. Agar wo sirf placeholder hai to ise ignore kar sakte ho.',
      steps: [
        'Agar value asli hai to use leak maano. Pehle provider par jaakar use revoke ya badlo.',
        'Use code se hatao aur environment variable se padho.',
        'Agar wo git mein commit ho chuki hai, to history se hatane ka tarika apne teammate se poochho, kyunki sirf line delete karna kaafi nahi hai.',
        'Secret ko is tool, chat ya ticket mein kabhi paste mat karo.',
        'Dobara scan karo.',
      ],
      verify:
        'Naye scan ke baad ye finding nahi dikhni chahiye, aur purani key kaam karna band kar deni chahiye.',
      caution: 'Ripple AI secrets ke liye jaan boojh kar koi automatic fix nahi banata.',
    },
  },
  dep_unused: {
    en: {
      whatItMeans:
        'A package listed in your dependency manifest is never imported or required in the scanned code files.',
      steps: [
        'Check if the package is needed only in config files or build scripts.',
        'If it was installed for an experiment and is no longer needed, uninstall it.',
        'If it is only used during development or testing, move it to devDependencies.',
        'Scan again.',
      ],
      verify:
        'After removing the unused package, this finding should no longer appear in scan results.',
      caution:
        'Runtime usage through dynamic string evaluation cannot be detected by static analysis.',
    },
    hi: {
      whatItMeans:
        'Dependency manifest mein likha package scanned code files mein kahin bhi import ya require nahi ho raha.',
      steps: [
        'Dekho ki kya ye package sirf config files ya build scripts ke liye chahiye.',
        'Agar ye purane experiment ke liye tha aur ab zaroorat nahi hai, to ise uninstall karo.',
        'Agar ye sirf development ya testing mein use hota hai, to devDependencies mein shift karo.',
        'Dobara scan karo.',
      ],
      verify:
        'Unused package hatane ke baad ye finding scan results mein nahi aani chahiye.',
      caution:
        'Dynamic string evaluation ke zariye runtime usage static analysis se detect nahi ho sakti.',
    },
  },
  dep_missing: {
    en: {
      whatItMeans:
        'An external package is imported in code but is not declared in dependencies of package.json or requirements.txt.',
      steps: [
        'Check whether the imported package was forgotten during dependency installation.',
        'Add the package to dependencies using your package manager.',
        'Check spelling of the imported module name.',
        'Scan again.',
      ],
      verify:
        'After declaring the dependency and scanning again, this finding should be cleared.',
      caution:
        'Global system packages or monorepo root installations may satisfy runtime imports.',
    },
    hi: {
      whatItMeans:
        'Code mein ek external package import ho raha hai par dependency file mein declared nahi hai.',
      steps: [
        'Dekho ki kya dependency install karte waqt ye package chhoot gaya tha.',
        'Apne package manager se is package ko dependencies mein add karo.',
        'Import kiye gaye module ke naam ki spelling check karo.',
        'Dobara scan karo.',
      ],
      verify:
        'Dependency declare karke dobara scan karne par ye finding hat jaani chahiye.',
      caution:
        'Global system packages ya parent monorepo root imports runtime par chal sakte hain.',
    },
  },
  dep_risky_version: {
    en: {
      whatItMeans:
        'A dependency specifies an unpinned range such as wildcard, latest, pre-1.0 range, or unpinned git URL.',
      steps: [
        'Inspect the version specifier in your package or requirements file.',
        'Pin the dependency to a tested semantic version range (e.g. ^1.2.0 or exact pin).',
        'Run your test suite to confirm compatibility.',
        'Scan again.',
      ],
      verify: 'After pinning the dependency version, this finding should be cleared.',
    },
    hi: {
      whatItMeans:
        'Dependency mein unpinned range di gayi hai jaise wildcard, latest, pre-1.0 ya unpinned git URL.',
      steps: [
        'Apni package ya requirements file mein version specifier check karo.',
        'Dependency ko kisi tested semantic version range par pin karo.',
        'Compatibility confirm karne ke liye apna test suite chalao.',
        'Dobara scan karo.',
      ],
      verify: 'Dependency version pin karne ke baad ye finding hat jaani chahiye.',
    },
  },
  lockfile_missing: {
    en: {
      whatItMeans:
        'A package manifest declares dependencies but no lockfile was found in the project root.',
      steps: [
        'Generate a lockfile by running npm install, yarn install, or pnpm install.',
        'Commit the generated lockfile to your version control repository.',
        'Scan again.',
      ],
      verify: 'After committing the lockfile, this finding should disappear on rescan.',
    },
    hi: {
      whatItMeans:
        'Package manifest mein dependencies hain par project root mein lockfile nahi mili.',
      steps: [
        'npm install, yarn install, ya pnpm install chala kar lockfile generate karo.',
        'Generated lockfile ko apne git repository mein commit karo.',
        'Dobara scan karo.',
      ],
      verify: 'Lockfile commit karke dobara scan karne par ye finding gayab ho jaani chahiye.',
    },
  },
  engines_missing: {
    en: {
      whatItMeans:
        'The project does not specify an engines.node field in package.json or an .nvmrc file.',
      steps: [
        'Determine the supported Node.js runtime version for your project.',
        'Add an engines field in package.json specifying the Node version.',
        'Optionally add an .nvmrc or .node-version file.',
        'Scan again.',
      ],
      verify: 'After declaring the engines field or version file, rescan to confirm it is resolved.',
    },
    hi: {
      whatItMeans:
        'Project mein package.json ke andar engines.node ya koi .nvmrc file nahi mili.',
      steps: [
        'Apne project ke liye supported Node.js version decide karo.',
        'package.json mein engines field add karke Node version specify karo.',
        'Optionally ek .nvmrc ya .node-version file create karo.',
        'Dobara scan karo.',
      ],
      verify: 'Engines field ya version file jodkar dobara scan karne par ye resolve ho jaana chahiye.',
    },
  },
  ci_missing: {
    en: {
      whatItMeans:
        'No CI/CD configuration files were detected in standard locations such as .github/workflows.',
      steps: [
        'Create a workflow configuration directory such as .github/workflows/.',
        'Add an automated pipeline file to run builds and automated checks on push.',
        'Scan again.',
      ],
      verify: 'After adding a CI workflow file, this finding should clear on rescan.',
    },
    hi: {
      whatItMeans:
        '.github/workflows jaise standard locations par koi CI/CD workflow configuration nahi mili.',
      steps: [
        '.github/workflows/ jaisi workflow directory banao.',
        'Push par build aur checks chalane ke liye automated pipeline file add karo.',
        'Dobara scan karo.',
      ],
      verify: 'CI workflow file add karke dobara scan karne par ye finding hat jaani chahiye.',
    },
  },
  ci_no_tests: {
    en: {
      whatItMeans:
        'CI workflow files exist but none of the execution steps run automated test commands.',
      steps: [
        'Open your CI workflow file in .github/workflows/.',
        'Add a run step that executes your project test suite (e.g. npm test or pytest).',
        'Scan again.',
      ],
      verify: 'After adding a test execution step in CI, this finding should no longer appear.',
    },
    hi: {
      whatItMeans:
        'CI workflow files hain par unke kisi bhi step mein test command nahi chal rahi.',
      steps: [
        '.github/workflows/ mein apni CI workflow file kholo.',
        'Ek run step add karo jo project ke tests chalaye (jaise npm test ya pytest).',
        'Dobara scan karo.',
      ],
      verify: 'CI mein test step jodkar dobara scan karne par ye finding nahi aani chahiye.',
    },
  },
  ci_secret_inline: {
    en: {
      whatItMeans:
        'A CI workflow file contains a potential credential or secret literal outside GitHub secrets syntax.',
      steps: [
        'Locate the line flagged in the workflow file.',
        'Move the secret value into your repository secret store (e.g. GitHub Actions secrets).',
        'Reference the secret using standard template syntax such as ${{ secrets.MY_SECRET }}.',
        'Scan again.',
      ],
      verify: 'After templating the secret, the finding should clear on the next scan.',
      caution: 'If a real credential was committed to git history, rotate it immediately.',
    },
    hi: {
      whatItMeans:
        'CI workflow file mein GitHub secrets syntax ke bahar koi hardcoded credential ya secret dikha hai.',
      steps: [
        'Workflow file mein flagged line check karo.',
        'Secret value ko repository secrets store mein shift karo.',
        'Template syntax jaise ${{ secrets.MY_SECRET }} use karke use reference karo.',
        'Dobara scan karo.',
      ],
      verify: 'Secret ko template syntax mein shift karne ke baad agli scan mein ye finding hat jaani chahiye.',
      caution: 'Agar real credential git history mein chala gaya tha, to use turant rotate karo.',
    },
  },
  docker_latest: {
    en: {
      whatItMeans:
        'A Dockerfile uses an untagged base image or the mutable :latest tag in a FROM directive.',
      steps: [
        'Open the Dockerfile and find the FROM instruction.',
        'Replace :latest with an explicit version tag or immutable digest.',
        'Build the image locally to check compatibility.',
        'Scan again.',
      ],
      verify: 'After specifying a pinned image tag, this finding should clear on rescan.',
    },
    hi: {
      whatItMeans:
        'Dockerfile ke FROM directive mein untagged base image ya :latest tag use ho raha hai.',
      steps: [
        'Dockerfile kholo aur FROM instruction dekho.',
        ':latest ki jagah explicit version tag ya immutable digest lagao.',
        'Compatibility check karne ke liye image locally build karo.',
        'Dobara scan karo.',
      ],
      verify: 'Pinned image tag lagane ke baad dobara scan par ye finding clear ho jaani chahiye.',
    },
  },
  test_script_missing: {
    en: {
      whatItMeans:
        'The package.json manifest lacks a configured test script even though test files exist in the project.',
      steps: [
        'Open package.json in your editor.',
        'Add or update the "scripts.test" command to invoke your test runner (e.g. vitest, jest).',
        'Run npm test locally to confirm it executes.',
        'Scan again.',
      ],
      verify: 'After configuring the test script, rescan to confirm the finding is gone.',
    },
    hi: {
      whatItMeans:
        'Project mein test files hone ke bawajood package.json mein koi configured test script nahi hai.',
      steps: [
        'Apne editor mein package.json kholo.',
        '"scripts.test" command add karo jo test runner chalaye (jaise vitest, jest).',
        'npm test locally chala kar check karo ki wo sahi chal raha hai.',
        'Dobara scan karo.',
      ],
      verify: 'Test script configure karne ke baad dobara scan karo, finding hat jaani chahiye.',
    },
  },
  generic: {
    en: {
      whatItMeans: 'Ripple AI has no written guidance for this kind of finding yet.',
      steps: [
        'Read the evidence and the likely cause.',
        'Open the file and line shown.',
        'Scan again after you change something.',
      ],
      verify: 'Scan again and check whether the finding is gone.',
    },
    hi: {
      whatItMeans:
        'Is tarah ki finding ke liye Ripple AI ke paas abhi likhi hui guidance nahi hai.',
      steps: [
        'Evidence aur likely cause padho.',
        'Dikhayi gayi file aur line kholo.',
        'Kuch badalne ke baad dobara scan karo.',
      ],
      verify: 'Dobara scan karo aur dekho ki finding gayi ya nahi.',
    },
  },
};

export function getHowToFix(ruleId: string, lang: Lang): HowToFixGuidance {
  const ruleData = HOW_TO_FIX_DATA[ruleId] ?? HOW_TO_FIX_DATA.generic;
  const guidance = ruleData[lang] ?? ruleData.en;
  return guidance;
}
