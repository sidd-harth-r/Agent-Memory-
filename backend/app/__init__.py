"""AgentMemory backend.

Thread limits are set before numpy/torch load: on memory-constrained Windows machines OpenBLAS otherwise tries to
allocate per-core buffers (16 threads here) and fails with "Memory allocation still failed". Override via env vars.
"""
import os

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "2")
os.environ.setdefault("MKL_NUM_THREADS", "2")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
