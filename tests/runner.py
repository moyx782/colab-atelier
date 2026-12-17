"""No GPU, connectors, files outside the test directory, or outbound requests."""
from pathlib import Path
import importlib.util,unittest,hashlib,tempfile,types,base64,threading,contextlib,io,sys
from unittest.mock import Mock,patch
def load():
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
    from build_runner import build
    r=types.ModuleType("test_worker")
    exec(compile(build('https://example.org/gallery/demo/'),'runner.py','exec'),r.__dict__)
    return r
class Runner(unittest.TestCase):
    def setUp(self):
        self.r=load()
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.r.ROOT=Path(self.tmp.name)
        (self.r.ROOT/'input').mkdir()
        (self.r.ROOT/'output').mkdir()
        self.r.unassign=Mock()
        self.r.setup=Mock(return_value=Mock())
        self.r._thread=True
        self.calls=[]
        self.r.remote=self.remote
        self.resume=False
        self.mismatch=False
        self.n=0
        self.refs=0
        self.seeds=[]
        self.render=self.r.draw;self.r.draw=self.draw
    def remote(self,cmd,token,raw=b'',**headers):
        self.calls.append(cmd)
        if cmd in ('open','next'):
            if self.n==8:return {'state':'idle'}
            self.refs+=1
            return dict(state='running',lease='test',job=dict(id='a'*32,width=1024,height=1024,idx=self.n,seed=100+self.n,prompt='test',ref='YQ=='))
        if cmd=='result':
            self.assertEqual(headers['X-Progress'],'1')
            self.assertEqual(int(headers['X-Index']),self.n)
            self.n+=1
            res={'digest':'bad' if self.mismatch else hashlib.sha256(raw).hexdigest()}
            if self.n<8 and not (self.resume and self.n==3):
                res['advance']={'idx':self.n,'seed':100+self.n}
            return res
        if cmd=='fail':return {}
        raise AssertionError(cmd)
    def draw(self,job,stop):
        self.seeds.append(job['seed'])
        p=self.r.ROOT/'output/test.png'
        p.write_bytes(str(job['seed']).encode())
        return p
    def run_one(self):
        with patch.object(self.r.threading,'Thread') as thread:
            self.r.main('test',True)
        self.r.unassign.assert_called_once()
        self.r.setup.return_value.terminate.assert_called_once()
    def test_batch(self):
        self.run_one()
        self.assertEqual(self.calls,['open']+['result']*8+['next'])
        self.assertEqual(self.seeds,list(range(100,108)))
        self.assertEqual(self.refs,1)
        self.assertEqual(self.r._state['verified'],8)
    def test_lost_ack(self):
        self.resume=True
        self.run_one()
        self.assertEqual(self.refs,2)
        self.assertEqual(self.seeds,list(range(100,108)))
    def test_corrupt(self):
        self.mismatch=True
        self.run_one()
        self.assertEqual(self.calls,['open','result','fail'])
    def test_reference(self):
        r=self.r
        job=self.remote('open','test')['job']
        mocks=Mock()
        mocks.post.return_value.json.return_value={'prompt_id':'test'}
        mocks.get.return_value.json.return_value={'test':{'status':{'status_str':'success'},'outputs':{'13':{'images':[{'subfolder':'','filename':'test.png'}]}}}}
        r.http=lambda:mocks
        stop=Mock();stop.wait.return_value=False
        with patch.object(r.base64,'b64decode',wraps=base64.b64decode) as dec:
            for i in range(8):
                job.update(seed=i,idx=i)
                self.assertEqual(self.render(job,stop).name,'test.png')
                graph=mocks.post.call_args.kwargs['json']['prompt']
                self.assertEqual(graph['11']['inputs']['denoise'],.76)
                self.assertEqual(graph['7']['class_type'],'VAEEncode')
            self.assertEqual(dec.call_count,1)
    def test_paused_before_inference(self):
        def cancel(stop):
            stop.set()
            return Mock()
        self.r.setup.side_effect=cancel
        with patch.object(self.r.threading,'Thread'):
            self.r.main('test',True)
        self.assertEqual(self.calls,['open'])
        self.assertNotIn('result',self.calls)
        self.r.unassign.assert_called_once()
if __name__=='__main__':unittest.main()
