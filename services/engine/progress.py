_state={'stage':'starting','verified':0}
_thread=None
def event(*args):
    _state['stage']=args[0]
    if args[0]=='verified':
        _state['verified']=args[1]
    if args[0]=='stopped':
        _state['failure']=args[1]
    if _thread is None:
        print(*args, flush=True)

def status():
    if _thread is None:
        return {'running':False,'stage':'not started'}
    _thread.join(32)
    return dict(_state,running=_thread.is_alive())

def start(ticket):
    global _thread
    if _thread is None:
        _thread=threading.Thread(target=main,args=(ticket,False),daemon=True)
        _thread.start()
    return dict(_state,running=_thread.is_alive())
