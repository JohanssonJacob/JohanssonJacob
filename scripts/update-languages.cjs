// Reads language byte totals through your existing GitHub CLI sign-in.
// Only aggregate percentages are written to public assets.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const root = path.resolve(__dirname,'..');
const owner = 'JohanssonJacob';
const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));

function api(endpoint, paginated=false) {
  return new Promise((resolve,reject) => {
    const args = ['api', ...(paginated ? ['--paginate','--slurp'] : []), endpoint];
    execFile('gh',args,{maxBuffer:20*1024*1024,windowsHide:true},(err,stdout) => {
      if (err) return reject(new Error('GitHub metadata request failed. Check sign-in and repository access.'));
      try { resolve(JSON.parse(stdout)); } catch { reject(new Error('Invalid GitHub API response')); }
    });
  });
}

// One row per language: name, a thin bar for its share of the total, and the percentage.
// Transparent background so it sits in the README; the theme only changes the ink colours.
function svg(entries, totalBytes, repoCount, privateCount, dark, date) {
  const ink = dark ? '#f0f6fc' : '#1f2328';
  const muted = dark ? '#9198a1' : '#59636e';
  const track = dark ? '#262c35' : '#e3e7eb';
  const width = 480, rowHeight = 26, trackX = 104, trackWidth = 316;
  const height = entries.length*rowHeight + 30;
  const percent = bytes => (100*bytes/totalBytes).toFixed(1);
  const rows = entries.map(([language,bytes],i) => {
    const y = i*rowHeight + 17;
    const fill = Math.max(3, trackWidth*bytes/totalBytes).toFixed(1);
    return `<text x="0" y="${y}" fill="${ink}">${escape(language)}</text><rect x="${trackX}" y="${y-5}" width="${trackWidth}" height="4" rx="2" fill="${track}"/><rect x="${trackX}" y="${y-5}" width="${fill}" height="4" rx="2" fill="${ink}"/><text x="${width}" y="${y}" text-anchor="end" fill="${muted}">${percent(bytes)}%</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc"><title id="title">Most used languages</title><desc id="desc">${escape(entries.map(([l,b])=>`${l}: ${percent(b)}%`).join(', '))}. Language bytes across ${repoCount} owned repositories, including ${privateCount} private repositories. Updated ${date}.</desc><g font-family="-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif" font-size="13">${rows}<text x="0" y="${height-4}" font-size="11" fill="${muted}">${repoCount} repositories, public and private · by bytes · updated ${date}</text></g></svg>`;
}

(async () => {
  const viewer = await api('user');
  if (viewer.login.toLowerCase() !== owner.toLowerCase()) throw new Error('Sign in as JohanssonJacob before generating private repository statistics.');
  const repos = (await api('user/repos?affiliation=owner&per_page=100',true)).flat().filter(r=>r.owner.login.toLowerCase()===owner.toLowerCase());
  const totals = {};
  // A small concurrency limit avoids bursts against the GitHub API.
  let next = 0;
  await Promise.all(Array.from({length:Math.min(4,repos.length)},async () => {
    while (next < repos.length) {
      const repo = repos[next++];
      const languages = await api(`repos/${repo.full_name}/languages`);
      for (const [language,bytes] of Object.entries(languages)) totals[language] = (totals[language]||0) + bytes;
    }
  }));
  let entries = Object.entries(totals).sort((a,b)=>b[1]-a[1]);
  const totalBytes = entries.reduce((sum,[,bytes])=>sum+bytes,0);
  if (!totalBytes) throw new Error('No language data returned; existing cards were preserved.');
  if (entries.length>7) entries = [...entries.slice(0,6),['Other',entries.slice(6).reduce((sum,[,bytes])=>sum+bytes,0)]];
  const privateCount = repos.filter(r=>r.private).length;
  const date = new Date().toISOString().slice(0,10);
  for (const theme of ['dark','light']) fs.writeFileSync(path.join(root,'assets',`languages-${theme}.svg`),svg(entries,totalBytes,repos.length,privateCount,theme==='dark',date));
  console.log(JSON.stringify({repositories:repos.length,privateRepositories:privateCount,languagePercentages:entries.map(([language,bytes])=>({language,percent:Number((100*bytes/totalBytes).toFixed(2))}))}));
})().catch(err=>{ console.error(err.message); process.exit(1); });
