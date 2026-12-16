"""只接受已核实的结构化字段。产物回读验证后才公开文件名。"""
import sys, json, os, re, tempfile, math
from datetime import date, timedelta
from pathlib import Path
from zipfile import ZipFile

BLUE, INK, RED, PALE='1F6FEB','162B51','D93025','F1F6FF'
FONT='PingFang SC'
def amount(n):
    return f'{n:,.2f}'.rstrip('0').rstrip('.')

def items(t):
    return [('城市间交通',t['transport_mode']+'往返',t['transport_budget'],1),('住宿',t['destination']+'酒店',t['lodging_per_night'],t['nights']),('市内交通','全程预算',t['local_transport_budget'],1)]

def cost_rows(d):
    t=d['trip']
    if not d.get('route'): return items(t)
    c=d['route']
    days=(date.fromisoformat(t['end_date'])-date.fromisoformat(t['start_date'])).days+1
    assert c['fare']*2==t['transport_budget'] and c['local']*days==t['local_transport_budget']
    return [('城市间交通',c['mode']+' · 往返',c['fare'],2),('住宿',t['destination']+'酒店 · 晚',t['lodging_per_night'],t['nights']),('市内交通','按出差天数估算',c['local'],days)]

def excel(p,d):
    import xlsxwriter,openpyxl
    t=d['trip']
    with xlsxwriter.Workbook(str(p),{'strings_to_formulas':False,'strings_to_urls':False}) as w:
        sh=w.add_worksheet('出差预算')
        sh.hide_gridlines(2)
        sh.set_landscape()
        sh.fit_to_pages(1,1)
        sh.freeze_panes(5,0)
        def fmt(bg='FFFFFF',fg=INK,size=12,bold=False,num=False):
            return w.add_format(dict(font_name=FONT,font_size=size,bold=bold,font_color='#'+fg,bg_color='#'+bg,align='right' if num else 'left',indent=1,valign='vcenter',text_wrap=True,num_format='#,##0' if num else 'General'))
        for i,x in enumerate([20,23,15,10,17,44]):sh.set_column(i,i,x)
        for k,h in enumerate([42,30,32,31,32,60,60,60,36,30]):sh.set_row(k,h)
        sh.merge_range('A1:F1',t['destination']+'出差预算   /   '+d['no'],fmt(INK,'FFFFFF',17,True))
        route=d.get('route',{})
        sh.merge_range('A2:F2',f"{d['name']}   {d['dept']}   {d['level']}       {t['start_date']} 至 {t['end_date']}    "+route.get('label',''),fmt(PALE))
        sh.merge_range('A3:F3','事由   '+t['purpose'],fmt())
        sh.merge_range('A4:F4','按行程估算，实际支出以有效票据为准。金额单位为元。',fmt('FFFFFF','52667D',10))
        sh.write_row(4,0,['费用类型','明细','单价','数量','小计','依据'],fmt(BLUE,'FFFFFF',12,True))
        total=0
        for i,row in enumerate(cost_rows(d),6):
            color='F6F8FA' if i%2 else 'FFFFFF'
            for j,v in enumerate(row):
                cell=fmt(color,num=j==2)
                if j==3:cell.set_align('center')
                sh.write(i-1,j,v,cell)
            sub=round(row[2]*row[3],2)
            total+=sub
            sh.write_formula(f'E{i}',f'=C{i}*D{i}',fmt(color,num=True),sub)
            sh.write(i-1,5,route.get('clauses',[d['basis']]*3)[i-6],fmt(color,size=10))
        sh.merge_range('A9:D9','预算合计',fmt(PALE,INK,13,True))
        sh.write_formula('E9','=SUM(E6:E8)',fmt(PALE,BLUE,13,True,True),round(total,2))
        sh.write('F9','人民币元',fmt(PALE))
        sh.merge_range('A10:F10',d['footer'],fmt('FFFFFF','62758C',10))
    book=openpyxl.load_workbook(p)
    assert book.active['E9'].value=='=SUM(E6:E8)'
    assert all(book.active[f'E{i}'].value==f'=C{i}*D{i}' for i in range(6,9))
    assert abs(openpyxl.load_workbook(p,data_only=True).active['E9'].value-total)<.005

def word(p,d):
    from docx import Document
    from docx.shared import Pt, RGBColor, Cm
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    t=d['trip']
    doc=Document()
    sec=doc.sections[0]
    sec.page_width=Cm(21)
    sec.page_height=Cm(29.7)
    sec.left_margin=sec.right_margin=Cm(2.1)
    sec.top_margin=sec.bottom_margin=Cm(1.8)
    def text(par,value,size=11,color=INK,bold=False):
        r=par.add_run(str(value))
        r.font.name=FONT
        r._element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'),FONT)
        r.font.size=Pt(size)
        r.font.color.rgb=RGBColor.from_string(color)
        r.bold=bold
        par.paragraph_format.space_before=Pt(5)
        par.paragraph_format.space_after=Pt(5)
    def grid(rows):
        table=doc.add_table(rows=0,cols=len(rows[0]))
        for i,row in enumerate(rows):
            for cell,v in zip(table.add_row().cells,row):
                fill=OxmlElement('w:shd')
                fill.set(qn('w:fill'), BLUE if not i else PALE if i%2 else 'F6F8FA')
                cell._tc.get_or_add_tcPr().append(fill)
                text(cell.paragraphs[0],v,10,'FFFFFF' if not i else INK,not i)
    total=sum(r[2]*r[3] for r in items(t))
    text(doc.add_paragraph(),'出差行程单',23,INK,True)
    route=d.get('route',{})
    text(doc.add_paragraph(),route.get('label',t['destination'])+'   /   '+d['no'],13,BLUE,True)
    grid([['出差人','部门及职级','目的地','预算合计'],[d['name'],d['dept']+' · '+d['level'],t['destination'],amount(total)+' 元']])
    text(doc.add_paragraph(),t['start_date']+' 至 '+t['end_date']+'　'+t['purpose'])
    text(doc.add_paragraph(),'每日安排',14,INK,True)
    start,end=map(date.fromisoformat,[t['start_date'],t['end_date']])
    days=(end-start).days+1
    assert 1<=days<=91
    schedule=[['日期','时间','拟安排','地点']]
    for i in range(days):
        plan='往返并办理公务' if days==1 else '抵达并确认安排' if i==0 else '返程' if i==days-1 else t['purpose']
        location=t['destination']
        when='待确认'
        if route and days>=2:
            if i==0:
                when='出发日'
                plan='抵达后办理入住，确认拜访时间'
                location=route['origin']+' → '+t['destination']
            elif i==days-1:
                when='返程日'
                plan='整理会谈纪要，退房后返程'
                location=t['destination']+' → '+route['origin']
            else:
                when='时间待约'
                location=t['destination']+' · '+t.get('visit_target','')
        schedule.append([str(start+timedelta(days=i)),when,plan,location])
    grid(schedule)
    text(doc.add_paragraph(),'预算与待订事项',14,INK,True)
    text(doc.add_paragraph(),f"住宿按每晚 {amount(t['lodging_per_night'])} 元估算，共 {t['nights']} 晚。")
    text(doc.add_paragraph(),f"{route.get('mode',t['transport_mode'])}往返预算 {amount(t['transport_budget'])} 元，市内交通 {amount(t['local_transport_budget'])} 元。")
    text(doc.add_paragraph(),'依据    '+d['basis'],10,'506481')
    text(doc.add_paragraph(),'待确认    往返班次、酒店和拜访时间。本行程单不代表预订成功。')
    text(sec.footer.paragraphs[0],d['footer'],10,'506481')
    doc.save(p)
    saved=Document(p)
    assert d['no'] in ' '.join(r.text for r in saved.paragraphs) and len(saved.tables[1].rows)==days+1
    assert saved.tables[1].cell(1,0).text==t['start_date'] and saved.tables[1].cell(days,0).text==t['end_date']

def ppt(p,d):
    from pptx import Presentation
    from pptx.util import Inches,Pt
    from pptx.enum.shapes import MSO_SHAPE
    from pptx.enum.text import PP_ALIGN,MSO_ANCHOR
    from pptx.dml.color import RGBColor
    report=Presentation()
    report.slide_width=Inches(13.333)
    report.slide_height=Inches(7.5)
    slide=report.slides.add_slide(report.slide_layouts[6])
    rgb=RGBColor.from_string
    def label(x,y,w,h,txt,size=14,c=INK,bold=False,right=False):
        frame=slide.shapes.add_textbox(Inches(x),Inches(y),Inches(w),Inches(h)).text_frame
        frame.margin_left=frame.margin_right=frame.margin_top=frame.margin_bottom=0
        frame.vertical_anchor=MSO_ANCHOR.MIDDLE
        frame.word_wrap=True
        par=frame.paragraphs[0]
        par.alignment=PP_ALIGN.RIGHT if right else PP_ALIGN.LEFT
        r=par.add_run()
        r.text=str(txt)
        r.font.name=FONT
        r.font.bold=bold
        r.font.size=Pt(size)
        r.font.color.rgb=rgb(c)
    def rect(x,y,w,h,c):
        s=slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
        s.fill.solid()
        s.fill.fore_color.rgb=rgb(c)
        s.line.fill.background()
        s.shadow.inherit=False
    top=d['top']
    count=len([r for r in d['rows'] if r['over']>0])
    total=sum(r['over'] for r in top)
    quarter=d['quarter']
    assert len(d['rows'])<=12
    label(.58,.31,11,.35,quarter+'    /    云帆科技    ·    差旅费用分析',13,BLUE,True)
    title=f"超支最高的 {len(top)} 个部门合计超出预算 {amount(total)} 元" if top else '各部门差旅支出均在预算内'
    label(.55,.74,12.25,.68,title,28,INK,True)
    label(.58,1.48,12,.36,f"本季度有 {len(d['rows'])} 个部门发生差旅支出，其中 {count} 个部门超出预算。金额单位为元。",13,'536782')
    cols=[(.7,2.1),(2.91,1.48),(4.55,1.48),(6.18,1.5)]
    rect(.56,2.12,7.32,.47,INK)
    for k,(x,w) in enumerate(cols):label(x,2.12,w,.47,['部门','实际支出','预算','差额'][k],12,'FFFFFF',True,k>0)
    height=min(.52,3.88/len(d['rows']))
    for i,r in enumerate(d['rows']):
        y=2.59+i*height
        if i%2==0:rect(.56,y,7.32,height,'F5F8FD')
        for k,(x,w) in enumerate(cols):
            v=[r['name'],amount(r['actual']),amount(r['budget']),('+' if r['over']>0 else '')+amount(r['over'])][k]
            label(x,y,w,height,v,12 if height>=.4 else 10,RED if k==3 and r['over']>0 else INK,i<len(top),k>0)
    rect(8.4,2.12,.025,4.18,'DBE4F2')
    label(8.8,2.1,3.9,.44,'超支重点',16,INK,True)
    for i,r in enumerate(top):
        y=2.82+i*.78
        label(8.8,y,1.98,.4,r['name'],14,INK,True)
        label(10.81,y,1.86,.4,'+'+amount(r['over']),17,RED,True,True)
        rect(8.8,y+.47,3.88,.055,'E6EDF8')
        rect(8.8,y+.47,3.88*r['over']/top[0]['over'],.055,RED)
    label(8.8,5.37,3.9,.38,'建议',13,BLUE,True)
    label(8.8,5.77,3.92,.7,'请优先复核超支部门的出差人次、交通和住宿支出，再调整预算。' if top else '按月跟踪预算执行情况，及时识别变化。',13,INK)
    rect(.56,6.78,12.15,.014,'D4DEEF')
    label(.58,6.9,8.1,.35,'来源    OA 费用统计 · '+quarter+'    '+d['source'],10,'52647A')
    label(8.7,6.9,4,.35,d['footer'],10,'52647A',False,True)
    report.save(p)
    deck=Presentation(p)
    assert len(deck.slides)==1
    body=' '.join(x.text for x in deck.slides[0].shapes if x.has_text_frame)
    assert quarter in body and d['source'] in body and all(r['name'] in body for r in top)

def deliver(d):
    out=Path('云帆Work产出')
    if out.is_symlink(): raise ValueError('输出文件夹无效')
    out.mkdir(mode=0o700,exist_ok=True)
    ext=d['kind']
    gen,title={'xlsx':(excel,'出差预算'),'docx':(word,'出差行程'),'pptx':(ppt,d.get('quarter','')+'差旅费用分析')}[ext]
    if d.get('route') and ext in ('xlsx','docx'):
        title=d['trip']['destination']+'_'+d['trip']['start_date'].replace('-','')+'_'+title+('_草稿' if '尚未提交' in d['no'] else '_'+d['no'])
    d['footer']='云帆科技 · '+d['dept']+' · 内部资料'
    filename=date.today().strftime('%Y%m%d')+'_'+title+'_'+re.sub(r'[^\w-]','',d['name'])[:32]
    with tempfile.TemporaryDirectory(dir=out) as temp:
        draft=Path(temp)/('result.'+ext)
        gen(draft,d)
        with ZipFile(draft) as z: assert z.testzip() is None
        for i in range(1,1000):
            final=out/(filename+('' if i==1 else '_'+str(i))+'.'+ext)
            try: os.link(draft,final)
            except FileExistsError: continue
            return final.name
    raise ValueError('同名文件过多')
if __name__=='__main__':
    os.umask(0o077)
    print(deliver(json.load(sys.stdin)))
