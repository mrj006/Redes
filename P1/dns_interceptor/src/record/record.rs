use std::collections::HashMap;
use std::sync::{Arc, LazyLock};
use parking_lot::Mutex;

static MAP: LazyLock<Arc<Mutex<HashMap<String, usize>>>> = LazyLock::new(|| build());

fn build() -> Arc<Mutex<HashMap<String, usize>>> {
    Arc::new(Mutex::new(HashMap::new()))
}

pub fn get(key: &str, records: usize) -> usize {
    let map = Arc::clone(&*MAP);
    let mut map = map.lock();
    
    let counter = map.entry(key.to_string()).or_insert(0);
    let current = *counter;
    *counter = (current + 1) % records as usize;
    current
}
