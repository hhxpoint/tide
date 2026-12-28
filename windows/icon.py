"""Optional regeneration of Tide's original Windows icon. Requires Pillow."""
from PIL import Image,ImageDraw
from pathlib import Path
S=24
im=Image.new('RGBA',(32*S,32*S));p=ImageDraw.Draw(im)
p.rounded_rectangle((0,0,32*S-1,32*S-1),8*S,fill='#082e39')
def curve(a,b,c,d):
    for k in range(101):
        t=k/100;u=1-t
        yield tuple(round(S*(a[i]*u**3+3*b[i]*t*u**2+3*c[i]*t*t*u+d[i]*t**3)) for i in range(2))
def ribbon(top,bot,color):
    pts=[pt for line in top+bot for pt in curve(*line)]
    p.polygon(pts,fill=color)
ribbon([((3,17),(12,17),(12,5),(23,7)),((23,7),(19,8),(16,14),(28,15))],[((28,15),(17,19),(17,12),(14,14)),((14,14),(10,18),(6,19),(3,17))],'#78f2da')
ribbon([((3,22),(11,22),(13,14),(20,18)),((20,18),(23,20),(25,21),(29,20))],[((29,20),(26,24),(22,24),(18,22)),((18,22),(13,19),(11,26),(3,22))],'#f2fffd')
p.ellipse((6*S,7*S,9*S,10*S),fill='#ffc366')
im.resize((256,256),Image.Resampling.LANCZOS).save(Path(__file__).with_name('Tide.ico'),sizes=[(x,x) for x in (16,20,24,32,40,48,64,128,256)])
