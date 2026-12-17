def unassign():
    try:
        from google.colab import runtime
        runtime.unassign()
    except Exception:
        event('release via plugin required')

def main(ticket,auto_release=True):
    # If an interactive caller disconnects, release after inactivity instead of holding a GPU.
    stop=threading.Event()
    guard=[time.monotonic()+960]
    def watchdog():
        while True:
            if time.monotonic()>guard[0]:
                unassign()
                return
            time.sleep(8)
    threading.Thread(target=watchdog,daemon=True).start()
    stage='open'
    proc=None
    token=None
    finished=0
    try:
        resp=remote('open',ticket)
        if resp.get('state')!='running':
            return
        token=resp.pop('lease')
        def heartbeat():
            while not stop.wait(35):
                try:
                    remote('heartbeat',token)
                except Exception:
                    stop.set()
        threading.Thread(target=heartbeat,daemon=True).start()
        stage='setup'
        proc=setup(stop)
        while resp.get('state')=='running' and not stop.is_set():
            guard[0]=time.monotonic()+750
            job=resp['job']
            stage='render'
            event('drawing',job['idx']+1,job['width'],job['height'])
            path=draw(job,stop)
            stage='upload'
            raw=path.read_bytes()
            out=remote('result',token,raw,**{'Content-Type':'image/png','X-Progress':'1','X-Job':job['id'],'X-Index':str(job['idx'])})
            if hashlib.sha256(raw).hexdigest()!=out.get('digest'):
                raise IOError('checksum mismatch')
            finished+=1
            event('verified',finished,len(raw))
            del raw
            path.unlink()
            advance=out.get('advance',{})
            if advance.get('idx')==job['idx']+1 and advance.get('seed')==job['seed']+1:
                job.update(idx=advance['idx'],seed=advance['seed'])
            else:
                resp=remote('next',token)
                if job.get('ref_ready') and resp.get('job',{}).get('id')!=job['id']:
                    (ROOT/'input'/(job['id']+'.jpg')).unlink(missing_ok=True)
        event('completed' if resp.get('state')=='idle' else 'interrupted',finished)
    except BaseException as err:
        event('stopped',stage,type(err).__name__,str(err)[:75] if type(err) in (ValueError,RuntimeError,TimeoutError) else '')
        if token:
            try:
                remote('fail',token,**{'X-Stage':stage})
            except Exception:
                pass
    finally:
        stop.set()
        if proc:
            proc.terminate()
        guard[0]=time.monotonic()+90
        if auto_release:
            unassign()
