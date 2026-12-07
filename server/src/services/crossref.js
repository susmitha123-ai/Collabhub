import { AppError } from '../middleware/errors.js';

export function normalizeDoi(input) {
  const doi=String(input||'').trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i,'').replace(/^doi:\s*/i,'');
  if(doi.length>255||!/^10\.\d{4,9}\/\S+$/i.test(doi)||/[\s<>"'\\]/.test(doi)) throw new AppError(400,'Enter a valid DOI, such as 10.1000/example');
  return doi.toLowerCase();
}

export async function fetchCrossrefWork(input,fetchImpl=globalThis.fetch) {
  const doi=normalizeDoi(input);
  let response;
  try {
    response=await fetchImpl(`https://api.crossref.org/works/${encodeURIComponent(doi)}`,{
      headers:{accept:'application/json','user-agent':`CollabHub/1.0${process.env.CROSSREF_MAILTO?` (mailto:${process.env.CROSSREF_MAILTO})`:''}`},
      signal:AbortSignal.timeout(8000)
    });
  } catch { throw new AppError(502,'Crossref is temporarily unavailable. Please try again.'); }
  if(response.status===404) throw new AppError(404,'Crossref could not find that DOI');
  if(!response.ok) throw new AppError(502,'Crossref is temporarily unavailable. Please try again.');
  let item;
  try {item=(await response.json()).message;} catch {throw new AppError(502,'Crossref returned an unreadable response');}
  const title=Array.isArray(item?.title)?item.title[0]:'';
  if(typeof title!=='string'||!title.trim()) throw new AppError(502,'Crossref did not return paper details for this DOI');
  const dateParts=item['published-print']?.['date-parts']?.[0]||item['published-online']?.['date-parts']?.[0]||item.issued?.['date-parts']?.[0];
  return {
    doi,
    title:title.trim().slice(0,1000),
    authors:(item.author||[]).map(author=>[author.family,author.given].filter(Boolean).join(', ')).filter(Boolean).slice(0,100),
    year:Number.isInteger(Number(dateParts?.[0]))?Number(dateParts[0]):null,
    journal:Array.isArray(item['container-title'])?String(item['container-title'][0]||'').slice(0,500):''
  };
}

const apaAuthor = author => {
  const [family,...given]=String(author||'').split(',').map(part=>part.trim());
  const initials=given.join(' ').split(/\s+/).filter(Boolean).map(name=>`${name[0].toUpperCase()}.`).join(' ');
  return initials?`${family}, ${initials}`:family;
};
export function formatApa(reference) {
  const authors=(reference.authors||[]).map(apaAuthor);
  const authorText=authors.length>20?`${authors.slice(0,19).join(', ')}, … ${authors.at(-1)}`:authors.join(', ');
  return `${authorText||'Unknown author'} (${reference.year||'n.d.'}). ${reference.title}. ${reference.journal||'Journal unavailable'}. https://doi.org/${reference.doi}`;
}
