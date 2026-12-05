import os,gzip,subprocess,glob
print(f"{'bundle':34} {'min KB':>8} {'gzip KB':>8} {'brotli KB':>10}")
for f in sorted(glob.glob('dist/*.js'), key=lambda x:(len(os.path.basename(x).split('-')[0]),x)):
    b=open(f,'rb').read(); g=len(gzip.compress(b,9))
    r=subprocess.run(['node','-e',"const z=require('zlib'),fs=require('fs');process.stdout.write(String(z.brotliCompressSync(fs.readFileSync(process.argv[1])).length))",f],capture_output=True,text=True).stdout
    print(f"{os.path.basename(f)[:-3]:34} {len(b)/1024:8.1f} {g/1024:8.1f} {int(r)/1024:10.1f}")
