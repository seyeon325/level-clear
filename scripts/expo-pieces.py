import sys,os; sys.path.insert(0,r'C:\Users\coiie\AppData\Local\Temp\claude\s\822521509868\scratchpad\pylib')
from PIL import Image,ImageDraw,ImageFilter,ImageChops
R=r'C:\Users\coiie\AppData\Local\Temp\claude\s\822521509868\scratchpad\expo\raw'
O=r'C:\Users\coiie\source\repos\level-clear\client\public\expo'
L=[]
for i in range(3):
    im=Image.open(f'{R}\\line{i}.png').convert('RGBA').crop((0,i*180,3542,i*180+180)); bg=Image.new('RGB',im.size,'white'); bg.paste(im,(0,0),im); L.append(bg)
for i,s in enumerate(L): s.crop((0,0,1132,180)).resize((755,120),Image.LANCZOS).save(f'{O}\\line{i}.webp',quality=90)
P={'w-gawi':(0,0,226),'i-scissors':(0,236,324),'i-mountain':(0,338,478),'i-balance':(0,842,942),'i-trophy':(0,966,1084),'t-rock':(0,486,830),
'i-run':(1,0,126),'t-paper':(1,158,556),'i-stop':(1,574,694),'i-rock':(1,714,840),'w-bawi':(1,872,1100),
'i-party':(2,0,122),'i-pin':(2,156,228),'w-bo':(2,258,380),'i-paper':(2,392,524),'t-scissors':(2,532,1098)}
sheet=Image.new('RGB',(1600,420),'#223344'); x=y=0
for k,(l,a,b) in P.items():
    c=L[l].crop((a,0,b,180))
    if k[0]!='i':
        base=(0,176,236) if k[0]=='w' else (46,40,38)
        r=c.split()[0]; al=r.point(lambda v:min(255,int((255-v)*255/(255-base[0]))))
        out=Image.new('RGBA',c.size,base+(0,)); out.putalpha(al)
    else:
        # 위첨자(각주 번호) 지우기: 위쪽 70px 의 가장자리에 붙은 작은 글자
        d=ImageDraw.Draw(c)
        if k=='i-mountain': d.rectangle((0,0,16,60),fill='white'); d.rectangle((122,0,140,60),fill='white')
        if k=='i-trophy': d.rectangle((104,0,118,62),fill='white')
        if k=='i-paper': d.rectangle((112,0,132,62),fill='white')
        if k=='i-balance': d.rectangle((96,0,100,60),fill='white')
        m=c.convert('L').point(lambda v:255 if v>=238 else 0).convert('L')
        f=m.copy(); 
        for p in [(0,0),(c.width-1,0),(0,179),(c.width-1,179)]:
            if f.getpixel(p)==255: ImageDraw.floodfill(f,p,128)
        al=f.point(lambda v:0 if v==128 else 255).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
        out=c.convert('RGBA'); out.putalpha(al)
    out=out.crop(out.getchannel('A').point(lambda v:255 if v>40 else 0).getbbox())
    out.save(f'{O}\\{k}.png',optimize=True)
    for e in ('webp',):
        q=f'{O}\\{k}.webp'
        if os.path.exists(q): os.remove(q)
    if x+out.width>1600: x=0; y+=190
    sheet.paste(out,(x,y),out); x+=out.width+14
sheet.save('pieces.png')
