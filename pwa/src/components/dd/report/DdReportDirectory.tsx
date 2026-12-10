import type {DdReportChapterSummary,DdReportRow} from '@/lib/dd-report-types';
import {DD_SUPERSEDED_GROUP_PREFIX} from '@/lib/dd-report-navigation';

export function DdReportDirectory({index,rows,slug}:{index:DdReportChapterSummary[];rows:DdReportRow[];slug:string}) {
  const priority=['business-plan','equity-story','capital-plan','financial-plan','unit-economics','production-plan','progress'];
  const descriptions=new Map(rows.filter(r=>r.cells.length===2).map(r=>[String(r.cells[0].value),String(r.cells[1].value)]));
  const superseded=(c:DdReportChapterSummary)=>Boolean(c.group_label?.startsWith(DD_SUPERSEDED_GROUP_PREFIX));
  const remaining=index.filter(c=>c.slug!=='source-index'&&c.slug!=='assumptions'&&c.slug!=='change-log'&&(!priority.includes(c.slug)||superseded(c)));
  const groups=[{name:'最初に読む',chapters:priority.flatMap(s=>index.filter(c=>c.slug===s&&!superseded(c)))},...[...new Set(remaining.map(c=>c.group_label))].map(name=>({name,chapters:remaining.filter(c=>c.group_label===name)})),{name:'計算条件',chapters:index.filter(c=>c.slug==='assumptions')},{name:'変更履歴',chapters:index.filter(c=>c.slug==='change-log')}];
  let number=0;
  return <div className="ddr-directory" aria-label="資料一覧">{groups.filter(group=>group.chapters.length).map(group=><section key={group.name} className={'ddr-directory-group'+(group===groups[0]?' ddr-directory-priority':'')}><h3>{group.name}</h3><div className="ddr-directory-entries">{group.chapters.map(c=>{
    const description=descriptions.get(c.title)||({'contracts':'締結済み契約、大学との協議状況・利用条件・燃料2案の契約論点','business-development-plan':'顧客・契約・採用・調達と、46工程・年度KPI','technical-development-plan':'5領域の開発・評価・体制と、42工程・年度KPI'} as Record<string,string>)[c.slug]||'',title=c.title==='UE'?'UE（ユニットエコノミクス）':c.title;
    return <a className="ddr-directory-item" key={c.slug} href={`/dd/${encodeURIComponent(slug)}?chapter=${c.slug}`} title={description}><span className="ddr-directory-number">{String(++number).padStart(2,'0')}</span><span className="ddr-directory-title">{title}</span><span className="ddr-directory-description">{description}</span></a>;
  })}</div></section>)}</div>;
}
