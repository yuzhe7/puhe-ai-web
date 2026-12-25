# -*- coding: utf-8 -*-
"""Parse official job-table .xlsx locally into JSON rows. Never sends data externally.
Input: xlsx path (argv[1]); Output: JSON on stdout with sheets and merged-cell header resolution.
"""
import json
import sys
import openpyxl

def norm(v):
    if v is None:
        return ""
    return str(v).replace("\n", "").replace("\r", "").replace(" ", "").strip()

HEADER_ALIASES = {
    "id": ["岗位代码", "职位代码", "岗位编号", "职位编号", "序号", "编号"],
    "unit": ["单位名称", "招录单位", "招聘单位", "用人司局", "用人单位", "主管部门"],
    "post": ["招聘岗位", "职位名称", "岗位名称", "职位名称及代码", "职位", "招考职位"],
    "cat": ["岗位类别", "职位类别", "考试类别", "招聘类别"],
    "nature": ["单位性质"],
    "degree": ["学历要求", "学历", "学历学位要求"],
    "award": ["学位要求", "学位"],
    "major": ["所学专业", "专业要求", "专业", "专业条件", "专业限制", "招考专业", "需求专业"],
    "other": ["其他要求", "其他条件", "备注", "资格条件", "岗位要求", "岗位条件", "职位要求"],
    "count": ["招聘人数", "招录人数", "计划人数", "招考人数", "招聘数量", "人数", "计划招录人数"],
}

NORM_ALIASES = [(k, [norm(x) for x in names]) for k, names in HEADER_ALIASES.items()]

def match_col(h):
    n = norm(h)
    if not n:
        return None
    for k, names in NORM_ALIASES:
        if n in names:
            return k
    for k, names in NORM_ALIASES:
        for nx in names:
            if len(nx) >= 3 and nx in n:
                return k
    return None

def parse_xlsx(source):
    """Parse an xlsx path or binary file-like object; returns {"rows": [...]}."""
    wb = openpyxl.load_workbook(source, read_only=False, data_only=True)
    rows_out = []
    for ws in wb.worksheets:
        grid = []
        for r in ws.iter_rows(min_row=1, max_row=min(ws.max_row or 0, 12000), values_only=True):
            grid.append(list(r))
        if not grid:
            continue
        # fill merged cells for header area (first 6 rows)
        for rng in ws.merged_cells.ranges:
            if rng.min_row > 6:
                continue
            val = grid[rng.min_row - 1][rng.min_col - 1] if rng.min_row - 1 < len(grid) and rng.min_col - 1 < len(grid[rng.min_row - 1]) else None
            for rr in range(rng.min_row, min(rng.max_row, len(grid)) + 1):
                for cc in range(rng.min_col, min(rng.max_col, len(grid[rr - 1])) + 1):
                    if grid[rr - 1][cc - 1] is None:
                        grid[rr - 1][cc - 1] = val
        # find header row(s) within first 8 rows: row with >=3 matched aliases
        best_idx, best_map, best_score = -1, {}, 0
        for i in range(min(8, len(grid))):
            m = {}
            score = 0
            for j, v in enumerate(grid[i]):
                k = match_col(v)
                if k and k not in m.values():
                    m[j] = k
                    score += 1
            if score > best_score:
                best_idx, best_map, best_score = i, m, score
        # two-row header support: if next row has sub-headers for unmapped columns (e.g. 学历/学位/所学专业 under 招聘岗位要求)
        if best_idx >= 0 and best_idx + 1 < len(grid):
            nxt = grid[best_idx + 1]
            sub_hits = 0
            extra_map = {}
            for j, v in enumerate(nxt):
                if j in best_map:
                    continue
                k = match_col(v)
                if k and k not in best_map.values() and k not in extra_map.values():
                    extra_map[j] = k
                    sub_hits += 1
            if best_map and sub_hits >= 1 and (len(best_map) >= 3):
                # also check row best_idx+2 doesn't look like header and looks like data (numeric count or code)
                data_start = best_idx + 2
                merged_map = dict(best_map)
                merged_map.update(extra_map)
                # skip rows that are repeated sub-header or pure unit merged continuation
                col_of = {v: k for k, v in merged_map.items()}
                for r_i in range(data_start, len(grid)):
                    r = grid[r_i]
                    get = lambda k: str(r[col_of[k]]).strip() if k in col_of and col_of[k] < len(r) and r[col_of[k]] is not None else ""
                    unit, post, major = get("unit"), get("post"), get("major")
                    degree, other = get("degree"), get("other")
                    cnt = get("count")
                    if not (unit or post or major):
                        continue
                    if unit in ("单位名称", "用人单位") or post in ("招聘岗位", "职位名称"):
                        continue
                    if not major and "不限" not in degree and "不限" not in unit:
                        # 部分表格专业在下一行合并延续：尝试从合并单元格已填充值获取；仍为空则跳过
                        pass
                    if not major and "不限" not in str(r):
                        continue
                    jid = get("id") or f"{ws.title}-{r_i + 1}"
                    p_cat = get("cat")
                    post_full = (f"{p_cat}-{post}" if p_cat and post and p_cat not in post else (post or p_cat or "岗位"))
                    rows_out.append({
                        "row": [jid, unit or "未标注单位", post_full, degree or "本科及以上", get("award") or "学士及以上", major or "不限", other, cnt or "1"],
                        "catHint": p_cat,
                        "natureHint": get("nature"),
                    })
                continue
        if best_idx < 0 or best_score < 3:
            continue
        col_of = {v: k for k, v in best_map.items()}
        for r_i in range(best_idx + 1, len(grid)):
            r = grid[r_i]
            get = lambda k: str(r[col_of[k]]).strip() if k in col_of and col_of[k] < len(r) and r[col_of[k]] is not None else ""
            unit, post, major = get("unit"), get("post"), get("major")
            if not (unit or post or major):
                continue
            if unit in ("单位名称", "用人单位") or major == "所学专业":
                continue
            jid = get("id") or f"{ws.title}-{r_i + 1}"
            p_cat = get("cat")
            post_full = (f"{p_cat}-{post}" if p_cat and post and p_cat not in post else (post or p_cat or "岗位"))
            rows_out.append({
                "row": [jid, unit or "未标注单位", post_full, get("degree") or "本科及以上", get("award") or "学士及以上", major or "不限", get("other"), get("count") or "1"],
                "catHint": p_cat,
                "natureHint": get("nature"),
            })
    return {"rows": rows_out[:15000]}


def main():
    print(json.dumps(parse_xlsx(sys.argv[1]), ensure_ascii=False))


if __name__ == "__main__":
    main()
