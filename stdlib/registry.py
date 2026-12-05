import pkgutil
import stdlib
import importlib
import inspect

builtins = {}
overloads = {}

for module in pkgutil.iter_modules(stdlib.__path__):
    full_name = f"stdlib.{module.name}"
    if module.name in ("registry", "dispatch"):
        continue
    loaded_module = importlib.import_module(full_name)
    members = inspect.getmembers(loaded_module, inspect.isfunction)

    for name, function in members:
        if not name.startswith("_") and function.__module__ == loaded_module.__name__:
            if hasattr(function, "__dispatch__"):
                if name in builtins:
                    raise ValueError(f"Overloaded function '{name}' conflicts with an ordinary function")
                overloads.setdefault(name, []).append(function)
            else:
                if name in builtins or name in overloads:
                    raise ValueError(f"Duplicate or conflicting function name: '{name}'")
                builtins[name] = function
        else:
            continue

def get_functions():
    return builtins.copy(), overloads.copy()