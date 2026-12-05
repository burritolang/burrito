from copy import deepcopy
from runtime.values import ShallowCopy

class Environment:
    def __init__(self, parent=None):
        self.parent = parent
        self.values = {}

    def define(self, name, value):
        if type(value) is ShallowCopy:
            self.values[name] = value.value
        elif type(value) in (list, tuple, dict, set):
            self.values[name] = deepcopy(value)
        else:
            self.values[name] = value

    def contains(self, name):
        if name in self.values:
            return True
        if self.parent is not None:
            return self.parent.contains(name)

        return False

    def get(self, name):
        if name in self.values:
            return self.values[name]
        if self.parent is not None:
            return self.parent.get(name)

        raise KeyError(name)