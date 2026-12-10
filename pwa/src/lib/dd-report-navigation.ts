import type {DdReportEdition} from './dd-report-types.ts';

export type DdPdfLocation={page:number;x:number;y:number};
export type DdPdfIndex=Record<string,DdPdfLocation>;
export function ddReportVersionLabel(edition:Pick<DdReportEdition,'revision'|'document_version'>){
  return edition.document_version?`v${edition.document_version}`:`r${edition.revision}`;
}
export function ddReportFilename(edition:Pick<DdReportEdition,'title'|'revision'|'document_version'>,format:'pdf'|'xlsx'){
  const company=edition.title.split('｜')[0].replace(/[\\/\x00-\x1f]/g,'_');
  return `${company}_DD_${format==='pdf'?'本文・図解':'数値計画・一覧表'}_${ddReportVersionLabel(edition)}.${format}`;
}
export function ddReportBundleFilename(edition:Pick<DdReportEdition,'title'|'revision'|'document_version'>){
  const company=edition.title.split('｜')[0].replace(/[\\/\x00-\x1f]/g,'_');
  return `${company}_DD_PDF+Excel_${ddReportVersionLabel(edition)}.zip`;
}
export function ddPdfMarker(slug:string,chapter:string,address?:string){
  return `https://amd-os-pwa.vercel.app/dd/${encodeURIComponent(slug)}?chapter=${encodeURIComponent(chapter)}&pdfAnchor=1${address?'#cell-'+address:''}`;
}
export function ddPdfLocation(index:DdPdfIndex|undefined,chapter:string,address?:string){
  return index?.[chapter+(address?'#cell-'+address:'')]??index?.[chapter];
}

export const DD_READING_PRIORITY=['source-index','business-plan','daily-execution-plan','equity-story','capital-plan','financial-plan','unit-economics','production-plan','progress'];
/** Chapters kept only as the record of a superseded plan follow the current chapters. */
export const DD_SUPERSEDED_GROUP_PREFIX='旧計画の記録';
export function orderDdReading<T extends {slug:string;sort_order:number;group_label?:string|null}>(chapters:T[]){const rank=(c:T)=>c.slug==='change-log'?1e6+1:c.slug==='assumptions'?1e6:c.group_label?.startsWith(DD_SUPERSEDED_GROUP_PREFIX)?5e5+c.sort_order:DD_READING_PRIORITY.includes(c.slug)?DD_READING_PRIORITY.indexOf(c.slug):100+c.sort_order;return [...chapters].sort((a,b)=>rank(a)-rank(b));}

/** Preserve saved links to contract rows from the former combined page. */
export function ddLegacyIpDestination(address?:string):{chapter:string;address:string}|null{
  const row=Number(address?.match(/\d+/)?.[0]);
  if(row===36)return {chapter:'ip-contracts',address:'B13'};
  return row>=19?{chapter:'contracts',address:address!}:null;
}
