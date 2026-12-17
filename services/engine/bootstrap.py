def setup(stop):
    global has_konya
    log = open('/content/setup.log','ab')
    def call(args, cwd='/content', timeout=300):
        event('prepare',args[0],args[1])
        if stop.is_set():raise RuntimeError('cancelled')
        deadline=time.monotonic()+timeout
        with subprocess.Popen(args,cwd=cwd,stdout=log,stderr=subprocess.STDOUT,start_new_session=True) as sub:
            try:
                while sub.poll() is None:
                    if stop.wait(.3):raise RuntimeError('cancelled')
                    if time.monotonic()>deadline:raise TimeoutError('setup')
                if sub.returncode:raise subprocess.CalledProcessError(sub.returncode,args[0])
            finally:
                if sub.poll() is None:
                    try:os.killpg(sub.pid,9)
                    except ProcessLookupError:pass
    if not (ROOT/'.git').is_dir():
        call(['git','init',str(ROOT)])
    if not (ROOT/'main.py').exists():
        call(['git','fetch','--depth=1','https://github.com/Comfy-Org/ComfyUI.git',COMMIT],ROOT)
        call(['git','checkout','--detach',COMMIT],ROOT)
    if subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT).decode().strip()!=COMMIT:
        raise ValueError('ComfyUI revision')
    # Pinned Hugging Face revisions. Reject truncated model files on reuse or resume.
    sizes=(13141730784,5242467968,253806246,938539208)
    def valid(path,size):
        if not path.is_file() or path.stat().st_size!=size:return False
        with path.open('rb') as f:
            return f.read(9)[8:9]==b'{'
    def download(spec):
        (repo,rel,dest),rev,size=spec
        dest=Path(dest)
        if valid(dest,size):
            return
        dest.parent.mkdir(parents=True,exist_ok=True)
        partial=dest.with_suffix('.part')
        url='https://huggingface.co/'+repo+'/resolve/'+rev+'/'+rel
        if not valid(partial,size):
            for attempt in range(2):
                if partial.exists() and partial.stat().st_size>=size:partial.unlink()
                try:
                    call(['curl','-fsSL','--connect-timeout','20','--max-time','540','-C','-','-o',str(partial),url],timeout=555)
                except subprocess.CalledProcessError as e:
                    if attempt:raise
                    if e.returncode in (33,36):partial.unlink(missing_ok=True)
                    continue
                if valid(partial,size):break
            if not valid(partial,size):raise ValueError('invalid model')
        partial.replace(dest)
        event('model',dest.name,size)
    extra=ROOT/'models/loras/konya_karasue.safetensors'
    def optional():
        extra.parent.mkdir(parents=True,exist_ok=True)
        partial=extra.with_suffix('.part')
        def good(path):
            if not path.is_file() or path.stat().st_size<1000000:return False
            with path.open('rb') as f:
                return f.read(9)[8:9]==b'{'
        if good(extra):return True
        try:
            call(['curl','-fsSL','--max-time','40','-o',str(partial),'https://civitai.com/api/download/models/3222520'],timeout=45)
            if good(partial):
                partial.replace(extra)
                return True
        except (subprocess.CalledProcessError,TimeoutError,OSError):
            pass
        finally:partial.unlink(missing_ok=True)
        return False
    import concurrent.futures
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        jobs=[pool.submit(download,spec) for spec in zip(downloads,REVS,sizes)]
        style=pool.submit(optional)
        install=pool.submit(call,[sys.executable,'-m','pip','install','--quiet','-r','requirements.txt'],ROOT,420)
        try:
            for future in concurrent.futures.as_completed(jobs+[install,style]):
                future.result()
            has_konya=style.result()
        except BaseException:
            stop.set()
            for future in jobs+[install,style]:future.cancel()
            raise
        finally:log.close()
    event('optional style',has_konya)
    if stop.is_set():raise RuntimeError('cancelled')
    proc=subprocess.Popen([sys.executable,'main.py','--listen','127.0.0.1','--port','8188',
                  '--disable-auto-launch','--disable-metadata'],cwd=ROOT,
                  stdout=open('/content/comfyui.log','wb'),stderr=subprocess.STDOUT)
    for _ in range(150):
        if stop.is_set():
            proc.terminate()
            raise RuntimeError('cancelled')
        if proc.poll() is not None:
            raise RuntimeError('comfy startup')
        try:
            if http().get(LOCAL+'/system_stats',timeout=3).ok:
                event('server ready')
                return proc
        except requests.RequestException:
            pass
        time.sleep(1)
    proc.terminate()
    raise TimeoutError('startup')
