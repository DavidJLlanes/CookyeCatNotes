import { describe, expect, it } from 'vitest';
import { createNote } from '@/core/note';
import { changeDate } from './calendarModel';
import { records, initial } from './catalogModel';

describe('Elementos de época', () => {
  it('ajusta el día al girar el mes y al salir de un año bisiesto', () => {
    expect(changeDate('2028-01-31','month',2)).toBe('2028-02-29');
    expect(changeDate('2028-02-29','year',2029)).toBe('2029-02-28');
  });
  it('conserva la eñe y agrupa las tildes', () => {
    expect(['Árbol','Ñandú','12','ü'].map(initial)).toEqual(['A','Ñ','#','U']);
    expect(records([createNote('a',1,{title:'Ñandú'})],false)[0]?.drawer).toBe('M–Q');
  });
  it('no clasifica por el título de una nota bloqueada', () => {
    const note = createNote('a',1,{locked:true,title:'Secreto'});
    expect(records([note],false)[0]).toMatchObject({title:'Nota privada',letter:'#',hidden:true});
  });
});
