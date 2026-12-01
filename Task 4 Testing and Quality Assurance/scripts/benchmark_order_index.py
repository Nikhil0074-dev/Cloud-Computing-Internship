import sqlite3,timeit,statistics,random,re,sys
sys.path.insert(0,'.')
db=sqlite3.connect(':memory:');db.executescript(open('app/schema.sql').read())
db.executemany("insert into users(username,password_hash) values(?,'x')",[(f'u{i}',) for i in range(1000)])
r=random.Random(1)
db.executemany("insert into tickets(user_id,title,description,category,priority,confidence) values(?,'t','d','Network',?,1)",[(i%1000+1,r.choice(['Low','Medium','High'])) for i in range(100000)])
q="""SELECT t.*,u.username FROM tickets t JOIN users u ON u.id=t.user_id ORDER BY CASE t.priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END, t.id DESC LIMIT 11 OFFSET 0"""
def m(label):
    ms=statistics.median(timeit.repeat(lambda:db.execute(q).fetchall(),number=10,repeat=5))*100
    print(label,f"{ms:.3f} ms");print("  plan:",[x[3] for x in db.execute('explain query plan '+q)]);return db.execute(q).fetchall()
db.execute("drop index if exists idx_tickets_order")
a=m('BEFORE')
db.execute("""create index idx_tickets_order on tickets((CASE priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END), id DESC)""")
b=m('AFTER');print('same rows',a==b)
