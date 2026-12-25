/**
 * 课程元数据与先修关系（纯函数，客户端/服务端共用）
 * 来源优先级：已登记课程库真实学分学时 > 文本中显式标注的学分学时 > 课程类型启发式（明确标注为估算）
 */
import { courses as coreCourses } from './dataset';

export interface ParsedCourse {
  name: string;
  credits: number;
  hours: number;
  semester: number; // 1-8
  metaEstimated: boolean; // 学分/学时非文本显式给出时为 true
}

const coreByName = new Map(coreCourses.map((c) => [c.name, c]));

/** 显式先修关系表（覆盖主引擎常见课程与高校通用工科主干链） */
export const PREREQ_MAP: Record<string, string[]> = {
  高等数学: [],
  线性代数: ['高等数学'],
  概率论与数理统计: ['高等数学'],
  概率论与数理统计A: ['高等数学'],
  大学物理: ['高等数学'],
  大学英语: [],
  程序设计基础: [],
  C语言程序设计: [],
  Python程序设计: [],
  Java程序设计: ['程序设计基础'],
  面向对象程序设计: ['程序设计基础'],
  数据结构与算法: ['程序设计基础'],
  数据结构: ['程序设计基础'],
  算法设计与分析: ['数据结构', '程序设计基础'],
  离散数学: [],
  数据库原理: ['数据结构', '程序设计基础'],
  数据库系统原理: ['数据结构'],
  操作系统原理: ['数据结构', '计算机组成原理'],
  操作系统: ['数据结构'],
  计算机网络: ['计算机组成原理'],
  计算机组成原理: ['数字电子技术'],
  计算机组成与结构: ['数字电子技术'],
  编译原理: ['数据结构', '操作系统原理'],
  软件工程: ['程序设计基础', '数据结构'],
  软件测试技术: ['软件工程'],
  软件体系结构: ['软件工程'],
  Web前端开发技术: ['程序设计基础'],
  Web开发技术: ['程序设计基础'],
  JavaWeb开发: ['Java程序设计'],
  微服务与分布式架构: ['计算机网络', '数据库原理'],
  信息安全基础: ['计算机网络'],
  密码学: ['信息安全基础'],
  机器学习: ['线性代数', '概率论与数理统计', 'Python程序设计'],
  机器学习导论: ['线性代数', 'Python程序设计'],
  深度学习: ['机器学习', '线性代数'],
  深度学习算法基础: ['机器学习'],
  人工智能导论: ['Python程序设计'],
  自然语言处理: ['机器学习', 'Python程序设计'],
  计算机视觉与模式识别: ['机器学习'],
  大数据技术基础: ['数据库原理', 'Python程序设计'],
  数据挖掘: ['数据库原理', '机器学习'],
  云计算架构: ['计算机网络', '操作系统原理'],
  电路: ['高等数学'],
  电路原理: ['高等数学'],
  模拟电子技术: ['电路'],
  数字电子技术: ['电路'],
  数字电路: ['电路'],
  模拟电路: ['电路'],
  信号与系统: ['高等数学'],
  数字信号处理: ['信号与系统'],
  通信原理: ['信号与系统'],
  自动控制原理: ['电路', '高等数学'],
  电机与电力拖动: ['电路'],
  电力系统分析: ['电路', '电机与电力拖动'],
  电力系统继电保护: ['电力系统分析'],
  高电压技术: ['电路'],
  发电厂变电站电气部分: ['电力系统分析'],
  新能源发电与并网技术: ['电力系统分析'],
  工程制图: [],
  工程测量: ['工程制图'],
  材料力学: ['理论力学', '高等数学'],
  理论力学: [],
  结构力学: ['材料力学'],
  水力学: ['大学物理'],
  水工钢筋混凝土: ['材料力学', '结构力学'],
  水工建筑物: ['水力学', '水工钢筋混凝土'],
  水利水电工程施工: ['水工建筑物'],
  水资源规划及利用: ['水力学', '工程水文学'],
  工程水文学: ['水力学'],
  水电站: ['水工建筑物'],
  土木工程施工: ['结构力学'],
  混凝土结构设计原理: ['材料力学'],
  基础工程: ['土力学'],
  土力学: ['材料力学'],
  宏观经济学: ['微观经济学'],
  财务管理: ['会计学原理'],
  财务会计: ['会计学原理'],
  成本会计: ['会计学原理'],
  审计学: ['财务会计'],
  中级财务会计: ['会计学原理'],
  市场营销学: ['管理学原理'],
  人力资源管理: ['管理学原理'],
  战略管理: ['管理学原理'],
  计量经济学: ['统计学', '宏观经济学'],
  民法: ['法理学'],
  刑法: ['法理学'],
  商法: ['民法'],
  民事诉讼法: ['民法'],
  刑事诉讼法: ['刑法'],
  经济法: ['民法'],
  国际法: ['法理学'],
  教育心理学: ['心理学基础', '教育学原理'],
  学科教学法: ['教育学原理'],
};

const LEVEL_SEMESTER: [RegExp, number][] = [
  [/毕业设计|毕业论文|毕业实习|岗位实习/, 8],
  [/专业实习|生产实习|综合实训|毕业实践|工程实践|课程设计/, 6],
  [/实习|实训|实践|实验/, 4],
  [/导论|概论|通识|大学英语|体育|军事|思政|思想道德|马克思主义|毛泽东|形势与政策/, 1],
  [/高等数学|线性代数|概率论|大学物理|程序设计基础|C语言|Python|大学语文|管理学原理|经济学原理|法理学/, 2],
  [/数据结构|电路|模拟电子|数字电子|理论力学|材料力学|水力学|计算机组成|微观经济学|会计学原理|民法|刑法/, 3],
  [/操作系统|计算机网络|数据库|软件工程|信号与系统|结构力学|电力系统|宏观经济学|财务管理|教育学/, 4],
  [/机器学习|深度学习|自然语言|计算机视觉|云计算|大数据|微服务|通信原理|继电保护|水工建筑物|水电站|刑法|审计|计量经济/, 5],
  [/前沿|专题|新技术|智能|优化|架构|开发框架/, 5],
];

export function inferSemester(courseName: string): number {
  for (const [re, sem] of LEVEL_SEMESTER) if (re.test(courseName)) return sem;
  return 4;
}

export function inferCourseMeta(courseName: string): { credits: number; hours: number; metaEstimated: boolean } {
  const c = coreByName.get(courseName);
  if (c) return { credits: c.credits, hours: c.hours, metaEstimated: false };
  if (/毕业设计|毕业论文/.test(courseName)) return { credits: 8, hours: 128, metaEstimated: true };
  if (/实习/.test(courseName)) return { credits: 2, hours: 32, metaEstimated: true };
  if (/实训|课程设计|综合实践|实验/.test(courseName)) return { credits: 2, hours: 32, metaEstimated: true };
  if (/导论|概论|体育/.test(courseName)) return { credits: 1, hours: 16, metaEstimated: true };
  return { credits: 2, hours: 32, metaEstimated: true };
}

export function courseCredits(courseName: string, fallbackMap?: Map<string, number>): number {
  const fromMap = fallbackMap?.get(courseName);
  if (typeof fromMap === 'number' && Number.isFinite(fromMap) && fromMap > 0) return fromMap;
  return inferCourseMeta(courseName).credits;
}

/** 返回某课程的建议先修课列表（显式表 + 同专业上下文里存在的基础先导课） */
export function prereqsFor(courseName: string, contextCourses: string[]): string[] {
  if (PREREQ_MAP[courseName]) return PREREQ_MAP[courseName];
  // 未在显式表中的课程：对明显的「专业核心/高阶」课，从上下文中找同学科基础先导课
  const out: string[] = [];
  const set = new Set(contextCourses);
  if (/开发|框架|框架技术|程序设计/.test(courseName) && !/基础/.test(courseName)) {
    if (set.has('程序设计基础')) out.push('程序设计基础');
    else if (set.has('Python程序设计')) out.push('Python程序设计');
    else if (set.has('Java程序设计')) out.push('Java程序设计');
  }
  if (/系统|网络|架构|云计算/.test(courseName) && set.has('计算机网络') && courseName !== '计算机网络') out.push('计算机网络');
  if (/智能|学习|预测|挖掘/.test(courseName)) {
    if (set.has('机器学习') && !/机器学习/.test(courseName)) out.push('机器学习');
    else if (set.has('Python程序设计')) out.push('Python程序设计');
  }
  return out.slice(0, 2);
}

const NON_COURSE_RE = /培养|目标|专业|学生|掌握|能力|要求|毕业|学分|学时|课程类别|课程性质|必修|选修|公共|通识教育|备注|序号|学期|考核方式|合计|小计|总计|教学|实践环节|实验教学|开课|单位|部门|性质|代码|编号|类别|结构|比例|说明|目录|表\d|第[一二三四五六七八九十]+/;

const COURSE_SUFFIX = /(学|原理|技术|设计|实务|基础|概论|导论|应用|工程|开发|管理|分析|制图|测量|施工|结构|力学|实践|实习|实验|程序设计|画法几何|英语|体育|数学|物理|化学|生物|历史|文学|写作|法学|宪法|民法|刑法|经济学|统计学|心理学|教育学|电路|电子|信号|系统)$/;

/** 从培养方案 / OCR 文本中解析课程清单（显式学分学时 > 课程库 > 启发式） */
export function parseCoursesFromText(rawText: string): { courses: ParsedCourse[]; textCreditsFound: number } {
  const text = String(rawText || '').slice(0, 80_000);
  const lines = text.split(/\r?\n/);
  const found = new Map<string, ParsedCourse>();
  let textCreditsFound = 0;

  const put = (rawName: string, creditsRaw?: string, hoursRaw?: string, semRaw?: string) => {
    const name = rawName.trim().replace(/^[《「『\d.、\s（(]+|[》」』）)\s]+$/g, '').replace(/\s+/g, '');
    if (name.length < 2 || name.length > 32) return;
    if (NON_COURSE_RE.test(name) && !coreByName.has(name)) return;
    if (!coreByName.has(name) && !COURSE_SUFFIX.test(name)) return;
    // 避免把长句尾巴当成课名
    if (/[的与和及或在为是对]/ .test(name) && !coreByName.has(name)) return;

    const cr = creditsRaw ? parseFloat(creditsRaw) : NaN;
    const hr = hoursRaw ? parseInt(hoursRaw, 10) : NaN;
    const hasTextCredit = Number.isFinite(cr) && cr > 0 && cr <= 20;
    const meta = inferCourseMeta(name);
    const credits = hasTextCredit ? cr : meta.credits;
    const hours = Number.isFinite(hr) && hr >= 8 && hr <= 400 ? hr : Math.round(credits * (name.includes('实验') || name.includes('实训') ? 24 : 16));
    let sem = semRaw ? parseInt(semRaw, 10) : NaN;
    if (!(sem >= 1 && sem <= 8)) sem = inferSemester(name);
    if (hasTextCredit) textCreditsFound += 1;

    const prev = found.get(name);
    if (!prev) {
      found.set(name, { name, credits, hours, semester: sem, metaEstimated: !hasTextCredit && meta.metaEstimated });
    } else if (hasTextCredit && prev.metaEstimated) {
      found.set(name, { name, credits, hours, semester: sem, metaEstimated: meta.metaEstimated && !Number.isFinite(hr) });
    }
  };

  // 1. 优先识别表格行：课程代码 课程名称 学分 学时（学期）—— 或 课程名称 学分 学时
  for (const line of lines) {
    const t = line.trim().replace(/\s+/g, ' ');
    if (!t) continue;
    const m1 = t.match(/^(?:[A-Za-z0-9]{4,16}\s+)?([一-龥A-Za-z0-9（）()·ⅠⅡ\-]{2,32}?)\s+(\d{1,2}(?:\.\d)?)\s+(\d{2,3})(?:\s+([1-8]))?(?=\s|$)/);
    if (m1 && !NON_COURSE_RE.test(m1[1])) put(m1[1], m1[2], m1[3], m1[4]);
    // 《课程名》格式
    for (const m of t.matchAll(/《([^《》]{2,32})》/g)) {
      const nearby = t.slice(m.index! + m[0].length, m.index! + m[0].length + 24);
      const cm = nearby.match(/(\d{1,2}(?:\.\d)?)\s*(?:学分)?\s*[,，/\s]\s*(\d{2,3})\s*(?:学时)?/);
      put(m[1], cm?.[1], cm?.[2]);
    }
  }

  // 2. 全文匹配已登记课程库课名
  for (const c of coreCourses) {
    if (text.includes(c.name)) {
      if (!found.has(c.name)) {
        found.set(c.name, { name: c.name, credits: c.credits, hours: c.hours, semester: inferSemester(c.name), metaEstimated: true });
      }
    }
  }

  // 3. 顿号/逗号/分号分隔的短课名清单（如学校招生网主要课程列表）
  for (const seg of text.split(/[、，,；;\n|（）()\t]+/)) {
    const s = seg.trim();
    if (s.length >= 3 && s.length <= 20 && COURSE_SUFFIX.test(s)) put(s);
  }

  const list = [...found.values()]
    .sort((a, b) => a.semester - b.semester || b.credits - a.credits || a.name.localeCompare(b.name, 'zh-CN'))
    .slice(0, 90);
  return { courses: list, textCreditsFound };
}
