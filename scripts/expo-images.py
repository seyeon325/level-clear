import sys,glob,os; sys.path.insert(0,r'C:\Users\coiie\AppData\Local\Temp\claude\s\822521509868\scratchpad\pylib')
from PIL import Image
R=r'C:\Users\coiie\AppData\Local\Temp\claude\s\822521509868\scratchpad\expo\raw'
O=r'C:\Users\coiie\source\repos\level-clear\client\public\expo'
os.makedirs(O,exist_ok=True)
L=[Image.open(f'{R}\\line{i}.png').convert('RGBA').crop((0,i*180,3542,i*180+180)) for i in range(3)]
for i,s in enumerate(L): s.crop((0,0,1132,180)).resize((755,120),Image.LANCZOS).save(f'{O}\\line{i}.webp',quality=90)
P={'w-gawi':(0,0,226),'i-scissors':(0,236,322),'i-mountain':(0,338,462),'i-balance':(0,844,940),'i-trophy':(0,970,1084),'t-rock':(0,486,830),
'i-run':(1,0,126),'t-paper':(1,158,556),'i-stop':(1,576,692),'i-rock':(1,716,838),'w-bawi':(1,872,1100),
'i-party':(2,0,122),'i-pin':(2,156,228),'w-bo':(2,260,378),'i-paper':(2,394,502),'t-scissors':(2,532,1098)}
sheet=Image.new('RGB',(1600,420),'#eee'); x=y=0
for k,(l,a,b) in P.items():
    c=L[l].crop((a,0,b,180)); bb=c.getbbox(); c=c.crop(bb); c.save(f'{O}\\{k}.webp',quality=92)
    if x+c.width>1600: x=0; y+=190
    sheet.paste(c,(x,y),c); x+=c.width+14
sheet.save('pieces.png')
tot=0
for f in sorted(glob.glob(R+r'\w*-*.*')):
    n=os.path.splitext(os.path.basename(f))[0]; im=Image.open(f).convert('RGB')
    big=im.copy(); big.thumbnail((1100,1100),Image.LANCZOS); p=f'{O}\\{n}.webp'; big.save(p,quality=74,method=6); tot+=os.path.getsize(p)
    if n.endswith('-0'):
        s=im.copy(); s.thumbnail((360,360),Image.LANCZOS); s.save(f'{O}\\{n}s.webp',quality=70,method=6)
print(tot/1e6,len(os.listdir(O)))
