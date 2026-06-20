mod store;
pub use store::*;

// No tests as the singleton is static, so the build (new) function will run
// before any logic required for the test can be run. And the get function is
// basically the same logic as the model's function, which is already tested.
