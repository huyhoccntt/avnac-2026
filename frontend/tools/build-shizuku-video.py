import sys
from pathlib import Path
sys.path.insert(0, str(Path('.sprite-deps').resolve()))
import cv2
import numpy as np
from PIL import Image, ImageDraw

video = r'C:/Users/pttru/Downloads/hướng_dẫn_tạo_sprite_nền_8c1d267c.mp4'
cap = cv2.VideoCapture(video)
frames = []
while True:
 ok, bgr = cap.read()
 if not ok: break
 frames.append(bgr)
def matte(bgr):
 rgb=cv2.cvtColor(bgr,cv2.COLOR_BGR2RGB).astype(np.float32)
 r,g,b=rgb[:,:,0],rgb[:,:,1],rgb[:,:,2]
 # Green screen dominance, including the green floor shadow.
 dominance=g-np.maximum(r,b)
 alpha=np.clip((70-dominance)/48,0,1)
 alpha[dominance>48]=0
 # Exclude the distant video watermark and retain the central subject.
 alpha[:,:470]=0; alpha[:,800:]=0
 mask=(alpha>0.35).astype('uint8')
 count,labels,stats,_=cv2.connectedComponentsWithStats(mask,8)
 if count>1:
  largest=1+np.argmax(stats[1:,cv2.CC_STAT_AREA])
  keep=cv2.dilate((labels==largest).astype('uint8'),np.ones((3,3),np.uint8))
  alpha*=keep
 # Suppress green spill along edges.
 rgb[:,:,1]=np.minimum(g,np.maximum(r,b)+12)
 return np.dstack((rgb.clip(0,255).astype('uint8'),(alpha*255).astype('uint8')))
period=34
# Select one complete cycle from the middle of the clip.
cycle=[matte(f) for f in frames[17:17+period]]
boxes=[]
for f in cycle:
 ys,xs=np.where(f[:,:,3]>64)
 boxes.append((xs.min(),ys.min(),xs.max()+1,ys.max()+1))
left=max(0,min(b[0] for b in boxes)-5)
top=max(0,min(b[1] for b in boxes)-4)
right=min(1280,max(b[2] for b in boxes)+5)
bottom=min(720,max(b[3] for b in boxes)+4)
print('fixed crop',left,top,right,bottom)
def cell(f):
 im=Image.fromarray(f,'RGBA').crop((left,top,right,bottom))
 scale=min(240/im.height,240/im.width)
 im=im.resize((round(im.width*scale),round(im.height*scale)),Image.Resampling.LANCZOS)
 canvas=Image.new('RGBA',(256,256))
 canvas.paste(im,((256-im.width)//2,248-im.height))
 return canvas
all_cells=[cell(f) for f in cycle]
out=Path('public/sprites');out.mkdir(parents=True,exist_ok=True)
sheet=Image.new('RGBA',(16*256,256))
for i in range(16):
 sheet.paste(all_cells[round(i*period/16)%period],(i*256,0))
sheet.save(out/'shizuku_walk.webp',quality=94,method=6)
native=[Image.fromarray(f,'RGBA').crop((left,top,right,bottom)) for f in cycle]
native[0].save(out/'shizuku_walk_animated.webp',save_all=True,append_images=native[1:],duration=[42 if i%3 else 41 for i in range(period)],loop=0,quality=94,method=1)
# Remove the connected pale background from the supplied idle art.
idle=Image.open(r'C:/Users/pttru/Downloads/7255d0e4-5e36-4ace-a761-31490b8e10a9.webp').convert('RGBA')
arr=np.array(idle)
rgb=arr[:,:,:3].astype(int)
bg=((rgb.min(axis=2)>225)&((rgb.max(axis=2)-rgb.min(axis=2))<18)).astype('uint8')
_,labels,_,_=cv2.connectedComponentsWithStats(bg,8)
edge=np.unique(np.concatenate([labels[0],labels[-1],labels[:,0],labels[:,-1]]))
edge=edge[edge!=0]
arr[:,:,3][np.isin(labels,edge)]=0
idle=Image.fromarray(arr).crop(Image.fromarray(arr).getbbox())
idle.thumbnail((480,480),Image.Resampling.LANCZOS)
canvas=Image.new('RGBA',(512,512))
canvas.paste(idle,((512-idle.width)//2,496-idle.height))
canvas.save(out/'shizuku_idle.webp',quality=94,method=6)
print('Exported',sheet.size,'and animated WebP',len(all_cells))
