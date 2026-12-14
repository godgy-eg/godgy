/* بديل صغير لمكتبة supabase-js — نفس الأسماء اللي اللوحة بتستخدمها،
   بس مبني على fetch مباشرة. الهدف: الصفحة تبقى ملف واحد صغير (حوالي 40 كيلو)
   من غير أي مكتبة خارجية ولا CDN. */
window.supabase = (function () {
  function createClient(url, key) {
    const SKEY = 'godgy.session';
    let session = null;
    try {
      session = JSON.parse(localStorage.getItem(SKEY) || 'null');
    } catch (e) {
      session = null;
    }
    function save(s) {
      session = s;
      try {
        if (s) localStorage.setItem(SKEY, JSON.stringify(s));
        else localStorage.removeItem(SKEY);
      } catch (e) {}
    }
    function token() {
      return (session && session.access_token) || key;
    }
    function headers(extra) {
      const h = Object.assign(
        { apikey: key, Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' },
        extra || {}
      );
      return h;
    }
    async function rest(path, opts) {
      const res = await fetch(url.replace(/\/$/, '') + path, opts);
      const text = await res.text();
      let body = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch (e) {
        body = text;
      }
      if (!res.ok) {
        const msg = (body && (body.message || body.error_description || body.msg)) || res.statusText;
        const err = new Error(msg);
        err.status = res.status;
        err.body = body;
        throw err;
      }
      return body;
    }

    function builder(table) {
      const q = { filters: [], order: null, limit: null, single: false, method: 'GET', body: null };
      const api = {
        select() {
          return api;
        },
        eq(col, val) {
          q.filters.push(col + '=eq.' + encodeURIComponent(val));
          return api;
        },
        order(col, o) {
          q.order = col + '.' + ((o && o.ascending === false) ? 'desc' : 'asc');
          return api;
        },
        limit(n) {
          q.limit = n;
          return api;
        },
        maybeSingle() {
          q.single = true;
          return api;
        },
        update(row) {
          q.method = 'PATCH';
          q.body = row;
          return api;
        },
        upsert(row) {
          q.method = 'POST';
          q.body = row;
          q.upsert = true;
          return api;
        },
        insert(row) {
          q.method = 'POST';
          q.body = row;
          return api;
        },
        delete() {
          q.method = 'DELETE';
          return api;
        },
        then(resolve, reject) {
          const params = q.filters.slice();
          if (q.order) params.push('order=' + q.order);
          params.push('limit=' + (q.limit || (q.single ? 1 : 1000)));
          const path = '/rest/v1/' + table + (params.length ? '?' + params.join('&') : '');
          const opts = { method: q.method, headers: headers() };
          if (q.upsert) opts.headers.Prefer = 'resolution=merge-duplicates,return=representation';
          if (q.single) opts.headers.Accept = 'application/vnd.pgrst.object+json';
          if (q.body) opts.body = JSON.stringify(q.body);
          rest(path, opts)
            .then((data) => resolve({ data: data, error: null }))
            .catch((error) => {
              if (q.single && error.status === 406) resolve({ data: null, error: null });
              else resolve({ data: null, error: error });
            });
        },
      };
      return api;
    }

    const auth = {
      async getSession() {
        return { data: { session: session } };
      },
      async signInWithPassword({ email, password }) {
        try {
          const s = await rest('/auth/v1/token?grant_type=password', {
            method: 'POST',
            headers: { apikey: key, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: email, password: password }),
          });
          save(s);
          return { data: { session: s }, error: null };
        } catch (e) {
          return { data: { session: null }, error: e };
        }
      },
      async signUp({ email, password }) {
        try {
          const s = await rest('/auth/v1/signup', {
            method: 'POST',
            headers: { apikey: key, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: email, password: password }),
          });
          if (s && s.access_token) save(s);
          return { data: { session: s && s.access_token ? s : null }, error: null };
        } catch (e) {
          return { data: { session: null }, error: e };
        }
      },
      async signOut() {
        try {
          await rest('/auth/v1/logout', { method: 'POST', headers: headers() });
        } catch (e) {}
        save(null);
        return { error: null };
      },
    };

    return {
      from: builder,
      auth: auth,
      rpc(fn, args) {
        return rest('/rest/v1/rpc/' + fn, {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify(args || {}),
        })
          .then((data) => ({ data: data, error: null }))
          .catch((error) => ({ data: null, error: error }));
      },
    };
  }
  return { createClient: createClient };
})();
