/**
 * 招聘记录元数据解析（纯轻量模块）
 * 独立拆出的原因：客户端工作台组件只需 recordMeta，若从 public-profile.ts 导入，
 * 会把该模块顶层加载的 esco.json / onet.json / jobs.json（合计约 3.8MB）拖进浏览器 bundle。
 */
import catalog from '../../public/evidence/catalog.json';

const names = new Set(catalog.map(([c]) => c));

const TAGS: [RegExp, string][] = [
  [/择业期内|应届|高校毕业生/, '应届/择业期'],
  [/中共党员|党员|共青团员/, '政治面貌'],
  [/证书|资格证|执业资格|职称/, '证书资格'],
  [/普通话|英语|外语|CET|四六级/, '语言要求'],
  [/计算机|软件|办公自动化/, '计算机能力'],
  [/户籍|生源|本地/, '户籍限制'],
  [/男性|女性|性别/, '性别要求'],
  [/基层|艰苦边远|服务期|最低服务/, '服务期'],
];

export type RecordMeta = {
  id: string;
  unit: string;
  post: string;
  degree: string;
  award: string;
  majorReq: string;
  other: string;
  count: string;
  codes: string[];
  tags: string[];
  text: string;
};

/** 招聘记录结构解析：原始 8 列中的专业要求与限制条件抽成可筛选、可溯源的标签与命中代码。 */
export function recordMeta(row: string[]): RecordMeta {
  const [id = '', unit = '', post = '', degree = '', award = '', majorReq = '', other = '', count = ''] = row;
  const codes = (majorReq.match(/(?<![0-9])[0-9]{6,7}[TK]*(?![0-9])/g) || [])
    .filter((c) => names.has(c));
  const tags = TAGS.filter(([re]) => re.test(other)).map(([, tag]) => tag);
  return { id, unit, post, degree, award, majorReq, other, count, codes, tags, text: [unit, post, degree, award, majorReq, other].join(' ') };
}
