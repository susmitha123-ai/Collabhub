import axios from 'axios';
const api=axios.create({baseURL:import.meta.env.VITE_API_URL||'http://localhost:5000',withCredentials:true,headers:{'Content-Type':'application/json'}});
api.interceptors.request.use(config=>{const token=document.cookie.split('; ').find(x=>x.startsWith('collabhub_csrf='))?.split('=').slice(1).join('=');if(token)config.headers['X-CSRF-Token']=decodeURIComponent(token);return config});
export const messageOf=e=>e?.response?.data?.message||'Something went wrong. Please try again.';
export default api;
