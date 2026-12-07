import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import api,{messageOf} from '../api/http.js';
import {Notice} from '../components/Shell.jsx';

export function JoinProjectAction({project,user}) {
  const [message,setMessage]=useState('');
  const [mine,setMine]=useState(null);
  const [error,setError]=useState('');
  const isMember=(project.members||[]).some(x=>String(x?._id||x)===String(user.id));
  useEffect(()=>{let active=true;api.get('/requests/me').then(r=>{if(active)setMine(r.data.requests.find(x=>String(x.project?._id||x.project)===String(project._id))||null)}).catch(()=>{});return()=>{active=false}},[project._id]);
  async function submit(e){e.preventDefault();setError('');try{const r=await api.post(`/projects/${project._id}/requests`,{message});setMine(r.data.request);setMessage('')}catch(err){setError(messageOf(err))}}
  if(isMember)return <Link className="button full" to={`/projects/${project._id}/workspace`}>Open team workspace <span>↗</span></Link>;
  if(project.status!=='open')return null;
  return <section className="join-action"><Notice>{error}</Notice>{mine?.status==='pending'&&<div className="request-state pending">Your request is waiting for the project owner.</div>}{mine?.status==='accepted'&&<Link className="button full" to={`/projects/${project._id}/workspace`}>Open team workspace <span>↗</span></Link>}{mine?.status!=='pending'&&mine?.status!=='accepted'&&<form onSubmit={submit}><label htmlFor="join-message">Tell the owner why you’d like to join</label><textarea id="join-message" minLength="5" maxLength="1000" required value={message} onChange={e=>setMessage(e.target.value)} placeholder="Share what you can bring to the project…"/><button className="button full">Request to join <span>↗</span></button></form>}{mine?.status==='rejected'&&<p className="request-state rejected">Your previous request was declined. You can send a new request if the project is still open.</p>}</section>;
}
