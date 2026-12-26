export async function store(container){
  const {Pool}= (await import('pg')).default;
  const pool=new Pool({host:container?'/var/run/postgresql':'127.0.0.1',
    port:container?5432:55433,database:'postgres',user:'lens',max:5,
    connectionTimeoutMillis:4000,statement_timeout:5000});
  pool.on('error',()=>console.error('Lost history connection.'));
  const query=async(text,params)=>(await pool.query(text,params)).rows;
  await query('SELECT id FROM drills LIMIT 0');
  return {
    list:()=>query('SELECT id, scenario, stage, created FROM drills ORDER BY created DESC LIMIT 30'),
    async add({id,scenario,data,app,stage}){
      await query('INSERT INTO drills(id,scenario,data,app,stage) VALUES($1,$2,$3,$4,$5)',[id,scenario,data,app,stage]);
      await query('DELETE FROM drills WHERE id IN (SELECT id FROM drills ORDER BY created DESC OFFSET 200)');
    },
    async get(id){return (await query('SELECT * FROM drills WHERE id=$1',[id]))[0]},
    async brief(id,brief){
      await query("UPDATE drills SET data=jsonb_set(data,'{brief}',$2::jsonb),updated=now() WHERE id=$1",[id,JSON.stringify(brief)]);
    },
    async transition(id,from,to){
      return (await query('UPDATE drills SET stage=$3,updated=now() WHERE id=$1 AND stage=$2 RETURNING id',[id,from,to])).length===1;
    },
    close:()=>pool.end()
  };
}
