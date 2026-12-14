import { useRef } from 'react';

// The same form payload keeps its key until the server confirms the result.
export function useIntent() {
  const intent = useRef({key:'', id:''});
  return {
    id(payload:unknown) {
      const key = JSON.stringify(payload);
      if(key!==intent.current.key) intent.current={key,id:crypto.randomUUID()};
      return intent.current.id;
    },
    done(){ intent.current={key:'',id:''}; }
  };
}
