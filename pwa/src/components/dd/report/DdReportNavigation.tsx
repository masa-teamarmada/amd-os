'use client';
import Link from 'next/link';
import {useState} from 'react';
import type {DdReportChapterSummary} from '@/lib/dd-report-types';
import {DD_SUPERSEDED_GROUP_PREFIX} from '@/lib/dd-report-navigation';
export function DdReportNavigation({slug,index,selected}:{slug:string;index:DdReportChapterSummary[];selected:string}) {
  const [query,setQuery]=useState('');
  const priority=['source-index','business-plan','equity-story','capital-plan','financial-plan','unit-economics','production-plan','progress'];
  const superseded=(c:DdReportChapterSummary)=>Boolean(c.group_label?.startsWith(DD_SUPERSEDED_GROUP_PREFIX)),first=(c:DdReportChapterSummary)=>priority.includes(c.slug)&&!superseded(c);
  const matches=(c:DdReportChapterSummary)=>c.title.includes(query.trim())||c.group_label.includes(query.trim());
  const groups=[...new Set(index.filter(c=>!first(c)&&c.slug!=='assumptions'&&c.slug!=='change-log').map(c=>c.group_label))];
  const link=(c:DdReportChapterSummary)=><Link key={c.slug} prefetch={false} href={`/dd/${encodeURIComponent(slug)}?chapter=${c.slug}`} aria-current={selected===c.slug?'page':undefined}>{c.title==='UE'?'UE（ユニットエコノミクス）':c.title}</Link>;
  return <nav className="ddr ddr-nav" aria-label="DDパッケージの資料目録">
    <label className="sr-only" htmlFor="dd-report-search">資料名を検索</label><input id="dd-report-search" value={query} onChange={e=>setQuery(e.target.value)} type="search" placeholder={`${index.length}資料から検索`}/>
    <h2 className="ddr-nav-group">最初に読む</h2>{priority.flatMap(key=>index.filter(c=>c.slug===key&&!superseded(c)&&matches(c)).map(link))}
    {groups.map(group=>{const chapters=index.filter(c=>c.group_label===group&&!first(c)&&c.slug!=='assumptions'&&c.slug!=='change-log'&&matches(c));return chapters.length?<div key={group}><h2 className="ddr-nav-group">{group}</h2>{chapters.map(link)}</div>:null;})}
    {index.some(c=>c.slug==='assumptions'&&matches(c))&&<div><h2 className="ddr-nav-group">計算条件</h2>{index.filter(c=>c.slug==='assumptions'&&matches(c)).map(link)}</div>}
    <div className="ddr-nav-footer"><Link prefetch={false} href={`/dd/${encodeURIComponent(slug)}/legacy`}>旧DDパッケ ↗</Link><Link prefetch={false} href={`/dd/${encodeURIComponent(slug)}/legacy?tab=documents`}>添付・証憑資料 ↗</Link>{index.filter(c=>c.slug==='change-log'&&matches(c)).map(link)}</div>
  </nav>;
}
