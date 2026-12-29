// Один и тот же файл работает и страницей, и фоновым потоком, в котором робот думает.
if(typeof document==='undefined')import('./worker.js');else import('./game.js');
