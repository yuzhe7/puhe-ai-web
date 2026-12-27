# -*- coding: utf-8 -*-
"""Generate a genuine .docx course reform prescription with python-docx."""
import json
import sys
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

def set_font(run, size=10.5, bold=False, color=None):
    run.font.name = "Microsoft YaHei"
    run.font.size = Pt(size)
    run.bold = bold
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    rfonts.set(qn("w:eastAsia"), "Microsoft YaHei")
    rfonts.set(qn("w:ascii"), "Microsoft YaHei")
    rfonts.set(qn("w:hAnsi"), "Microsoft YaHei")
    if color:
        run.font.color.rgb = RGBColor(*color)

def shade_cell(cell, fill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tcPr.append(shd)

def set_borders(table):
    tblPr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "4")
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), "CBD5E1")
        borders.append(el)
    tblPr.append(borders)

def add_table(doc, headers, rows, widths=None, font_size=9):
    t = doc.add_table(rows=1 + len(rows), cols=len(headers))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = True
    set_borders(t)
    for j, h in enumerate(headers):
        cell = t.cell(0, j)
        cell.text = ""
        p = cell.paragraphs[0]
        r = p.add_run(str(h))
        set_font(r, font_size, True, (30, 58, 138))
        shade_cell(cell, "EFF6FF")
    for i, row in enumerate(rows, start=1):
        for j, val in enumerate(row):
            cell = t.cell(i, j)
            cell.text = ""
            p = cell.paragraphs[0]
            r = p.add_run(str(val) if val is not None else "—")
            set_font(r, font_size)
    if widths:
        for j, w in enumerate(widths):
            for row in t.rows:
                row.cells[j].width = Cm(w)
    return t

def h1(doc, text):
    p = doc.add_paragraph()
    p.space_after = Pt(4)
    r = p.add_run(text)
    set_font(r, 15, True, (15, 23, 42))
    return p

def h2(doc, text):
    p = doc.add_paragraph()
    r = p.add_run(text)
    set_font(r, 12, True, (29, 78, 216))
    return p

def para(doc, text, size=10, color=(30, 41, 59), bold=False):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(3)
    r = p.add_run(text)
    set_font(r, size, bold, color)
    return p

def build_docx(d, out_path):
    """Build the prescription into a file path or a binary file-like object (e.g. BytesIO)."""
    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Cm(21)
    sec.page_height = Cm(29.7)
    sec.top_margin = Cm(1.8)
    sec.bottom_margin = Cm(1.8)
    sec.left_margin = Cm(1.9)
    sec.right_margin = Cm(1.9)

    normal = doc.styles["Normal"]
    normal.font.name = "Microsoft YaHei"
    normal.font.size = Pt(10.5)
    normal._element.get_or_add_rPr().append(OxmlElement("w:rFonts"))
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")

    meta, pe, rx = d["meta"], d["publicEvidence"], d["demoReform"]
    p0 = doc.add_paragraph()
    p0.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p0.add_run("谱合产教 AI · 专业课程改革诊断与处方单")
    set_font(r, 18, True, (15, 23, 42))
    p1 = doc.add_paragraph()
    p1.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r1 = p1.add_run(f"编号：RX-{meta['code']}-{meta['generatedAt'].replace('-', '')}｜生成日期：{meta['generatedAt']}｜解析规则：{meta.get('parserVersion', 'ug-parser-v3')}")
    set_font(r1, 8.5, False, (100, 116, 139))

    h2(doc, "基本信息与核心结论")
    add_table(doc, ["专业名称", "专业代码", "专业属性", "课程来源"], [
        [meta["name"], meta["code"], meta["majorScopeLabel"], meta["courseOrigin"]],
    ], font_size=9)
    add_table(doc, ["统招精确代码岗位", "含专业类扩展岗位", "参照改革目标岗位", "改前 → 改后岗位匹配率"], [[
        f"{pe['exactJobs']} 条", f"{pe['expandedJobs']} 条", rx["targetJob"]["title"], f"{rx['beforeMatch']}% → {rx['afterMatch']}%（+{round(rx['afterMatch']-rx['beforeMatch'], 1)}）"
    ]], font_size=9)

    h1(doc, "一、就业公开证据画像（石家庄 2026 统招口径）")
    para(doc, f"精确代码命中 {pe['exactJobs']} 条，含专业类扩展命中 {pe['expandedJobs']} 条（其中仅专业类命中 {pe['classOnlyJobs']} 条），覆盖用人单位 {pe['units']} 家、招聘人数合计 {pe['headcount']} 人。护城河指数：{pe['moatScore'] if pe['moatScore'] is not None else '样本不足（<2条）'}；平均每岗同时向 {pe['avgAccepted']} 个本科专业开放。另有「不限专业」岗位 {pe['unlimitedTotal']} 条，单独统计未摊入本专业指标。")
    add_table(doc, ["岗位ID", "用人单位", "岗位类别", "招聘人数", "命中方式", "专业要求（原文摘录）"], [
        [s["id"], s["unit"], s["post"], s["count"], ("精确代码" if s["exact"] else "专业类扩展"), (s["majorReq"] or "")[:90]]
        for s in pe["sampleJobs"]
    ], font_size=8)
    para(doc, "注：单岗直链未公开的行以人社局正式招聘公告原页为准（链接见在线页面）。", size=8.5, color=(100, 116, 139))

    h1(doc, f"二、面向「{rx['targetJob']['title']}」的课程改革三清单")
    h2(doc, "2.1 保留强化（现有优势课程）")
    add_table(doc, ["课程名称", "学分", "学时", "支撑高需求技能"], [
        [c["name"], c["credits"], c["hours"], "、".join(c["skills"]) or "核心基础支撑"] for c in rx["keepCourses"]
    ], font_size=9)
    h2(doc, "2.2 缺口补足（优先现有课，无合适课则拟新设微模块）")
    add_table(doc, ["拟增课程 / 模块", "类型", "学分", "学时", "目标技能", "依据"], [
        [c["name"], ("拟新设模块" if c.get("isNewModule") else "现有课程"), c["credits"], c["hours"], c["targetSkill"], c["reason"]]
        for c in rx["addCourses"]
    ], font_size=8.5)
    h2(doc, "2.3 学时复核（不轻言删减，核查项目化改造空间）")
    add_table(doc, ["课程名称", "学分", "学时", "复核理由"], [
        [c["name"], (c["credits"] if c["credits"] is not None else "按培养方案"), (c["hours"] if c["hours"] is not None else "按培养方案"), c["reason"]]
        for c in rx["reviewCourses"]
    ], font_size=8.5)

    h1(doc, "三、可执行落地：8 学期排课路线图与先修校验")
    para(doc, f"约束条件：单学期新增学分上限 {rx.get('semesterCap', 8)} 学分（第 2–7 学期）＋先修课优先前置。新增总学分约 {rx['addCredits']} 学分 / {rx['addHours']} 学时。")
    add_table(doc, ["学期", "现有课程（按推断/导入学期）", "现有学分", "建议新增课程/模块", "新增学分", "学期总学分估算"], [
        [s["label"], "、".join(c["name"] for c in s["existingCourses"]) or "—", s["existingCredits"],
         "、".join(f"{a['name']}({a['credits']})" for a in s["addedCourses"]) or "—", s["addedCredits"], s["totalCreditsEst"]]
        for s in rx.get("roadmap", [])
    ], font_size=8)
    if rx.get("prereqIssues"):
        para(doc, "先修风险提醒（须教研室重点核对）：", bold=True)
        for it in rx["prereqIssues"]:
            para(doc, f"· {it['course']}（拟开第 {it['assignedSemester']} 学期）：{it['hint']}", size=9)

    h1(doc, "四、教研室审议与反馈（打印后填写或在线批注）")
    add_table(doc, ["审议项", "意见记录"], [
        ["课程增删可行性（师资/实验条件/开课学期）", "\n\n"],
        ["学分与毕业要求符合性意见", "\n\n"],
        ["修改结论", "□ 同意试行    □ 修改后试行    □ 暂缓    负责人签字：__________    日期：____年__月__日"],
    ], font_size=9)

    h1(doc, "口径与边界声明")
    for i, dis in enumerate(d["disclaimers"], start=1):
        para(doc, f"{i}. {dis}", size=8.5, color=(71, 85, 105))

    doc.save(out_path)


def main():
    with open(sys.argv[1], "r", encoding="utf-8") as f:
        d = json.load(f)
    build_docx(d, sys.argv[2])


if __name__ == "__main__":
    main()
